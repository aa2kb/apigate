import path from "node:path";
import { checkServerIdentity, TLSSocket } from "node:tls";
import { pathToFileURL } from "node:url";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

import { errorCode } from "../../worker/lib/error-code.ts";

function isLocal(url: URL): boolean {
  return ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
}

function isDatabaseAddress(url: URL): boolean {
  return (
    ["postgresql:", "postgres:"].includes(url.protocol) &&
    Boolean(url.hostname && url.username) &&
    url.pathname.length >= 2 &&
    !url.hash
  );
}

function acceptsTransport(url: URL): boolean {
  return url.search === "?sslmode=verify-full" || (isLocal(url) && !url.search);
}

function migrationTarget(connectionString: string, expectedDatabase?: string): URL {
  const url = new URL(connectionString);
  const loopback = isLocal(url);
  if (
    !isDatabaseAddress(url) ||
    (url.port && url.port !== "5432" && !loopback) ||
    !acceptsTransport(url) ||
    (expectedDatabase && (url.pathname !== `/${expectedDatabase}` || loopback))
  ) {
    throw Object.assign(new Error("Expected a direct connection with certificate verification"), {
      code: "MIGRATION_URL",
    });
  }
  return url;
}

// pg_stat_ssl may only describe the provider's internal hop. Check the actual connection before DDL.
function hasEncryption(socket: { readonly encrypted: boolean }): boolean {
  return socket.encrypted;
}

function requireVerifiedPeer(client: Client, url: URL): void {
  const socket = client.connection.stream;
  if (
    !(socket instanceof TLSSocket) ||
    !hasEncryption(socket) ||
    !socket.authorized ||
    checkServerIdentity(url.hostname.replaceAll(/^\[|\]$/g, ""), socket.getPeerCertificate())
  ) {
    throw Object.assign(new Error("Unverified migration connection"), { code: "MIGRATION_TLS" });
  }
}

async function requireDatabase(client: Client, expectedDatabase: string): Promise<void> {
  const { rows } = await client.query<{ name: string }>("select current_database() as name");
  if (rows[0]?.name !== expectedDatabase) {
    throw Object.assign(new Error("Unexpected migration target"), {
      code: "MIGRATION_DATABASE",
    });
  }
  console.log("Verified migration peer and database");
}

/** Run once per release using the direct endpoint. Never put this URL in Worker bindings. */
export async function migrateDatabase(
  connectionString: string,
  expectedDatabase?: string,
): Promise<void> {
  const url = migrationTarget(connectionString, expectedDatabase);
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 60_000,
  });
  try {
    await client.connect();
    if (url.search === "?sslmode=verify-full") requireVerifiedPeer(client, url);
    if (expectedDatabase) await requireDatabase(client, expectedDatabase);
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
