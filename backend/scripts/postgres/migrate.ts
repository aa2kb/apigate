import path from "node:path";
import { checkServerIdentity, TLSSocket } from "node:tls";
import { pathToFileURL } from "node:url";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

import { errorCode } from "../../worker/lib/error-code.ts";

/** Run once per release using the direct endpoint. Never put this URL in Worker bindings. */
export async function migrateDatabase(connectionString: string, expectedDatabase?: string) {
  const url = new URL(connectionString);
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    url.pathname.length < 2 ||
    url.hash ||
    (url.port && url.port !== "5432" && !loopback) ||
    (url.search !== "?sslmode=verify-full" && !(loopback && !url.search)) ||
    (expectedDatabase && (url.pathname !== `/${expectedDatabase}` || loopback))
  ) {
    throw Object.assign(new Error("Expected a direct connection with certificate verification"), {
      code: "MIGRATION_URL",
    });
  }
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 60_000,
  });
  try {
    await client.connect();
    // pg_stat_ssl can describe a provider's internal hop. Verify the actual
    // migration socket, its trusted chain and its peer name before doing DDL.
    if (url.search === "?sslmode=verify-full") {
      const socket = client.connection.stream;
      if (
        !(socket instanceof TLSSocket) ||
        !socket.encrypted ||
        !socket.authorized ||
        checkServerIdentity(url.hostname.replaceAll(/^\[|\]$/g, ""), socket.getPeerCertificate())
      ) {
        throw Object.assign(new Error("Unverified migration connection"), {
          code: "MIGRATION_TLS",
        });
      }
    }
    if (expectedDatabase) {
      const { rows } = await client.query<{ name: string }>("select current_database() as name");
      if (rows[0]?.name !== expectedDatabase) {
        throw Object.assign(new Error("Unexpected migration target"), {
          code: "MIGRATION_DATABASE",
        });
      }
      console.log("Verified migration peer and database");
    }
    await client.query("select pg_advisory_lock(84011381)");
    await migrate(drizzle(client), {
      migrationsFolder: path.resolve(import.meta.dirname, "../../db/postgres"),
    });
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await migrateDatabase(
      process.env.POSTGRES_MIGRATION_URL ?? "",
      process.env.EXPECTED_POSTGRES_DATABASE,
    );
    console.log("Postgres migrations applied");
  } catch (error) {
    console.error(
      `Postgres migration failed (${errorCode(error)}). Check the target, TLS, privileges and migration history.`,
    );
    process.exitCode = 1;
  }
}
