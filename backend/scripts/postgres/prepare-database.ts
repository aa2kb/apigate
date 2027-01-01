import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Client } from "pg";

import { migrateDatabase } from "./migrate.ts";
import { setting } from "./setting.ts";

// A disposable server for CI and local demos. Only the owner can read its directory.
function startCluster(url: URL): () => void {
  const bin =
    setting(process.env.PG_BINDIR) ??
    execFileSync("pg_config", ["--bindir"], { encoding: "utf8" }).trim();
  const folder = mkdtempSync(path.join(tmpdir(), "gateway-pg-"));
  const data = path.join(folder, "db");
  const password = path.join(folder, "password");
  const ctl = (...args: string[]): Buffer =>
    execFileSync(path.join(bin, "pg_ctl"), ["-D", data, "-w", ...args], { stdio: "ignore" });
  writeFileSync(password, url.password, { mode: 0o600 });
  try {
    execFileSync(
      path.join(bin, "initdb"),
      [
        "-D",
        data,
        "-A",
        "scram-sha-256",
        "-U",
        url.username,
        `--pwfile=${password}`,
        "--encoding=UTF8",
        "--no-locale",
        "--no-sync",
      ],
      { stdio: "ignore" },
    );
    ctl(
      "-l",
      path.join(folder, "pg.log"),
      "-o",
      `-p ${url.port} -h 127.0.0.1 -k '' -c log_min_error_statement=panic`,
      "start",
    );
  } catch {
    throw new Error(
      "Cannot start the test cluster. Check PG_BINDIR and TEST_POSTGRES_PORT or supply TEST_POSTGRES_URL.",
    );
  }
  return () => {
    ctl("-m", "fast", "stop");
    rmSync(folder, { recursive: true });
  };
}

/** Create a disposable test database and return its cleanup routine. */
export default async function prepareDatabase(): Promise<() => Promise<void>> {
  const connectionString = process.env.APIGATE_TEST_DATABASE;
  if (!connectionString) throw new Error("Expected a disposable local database");
  const url = new URL(connectionString);
  const name = url.pathname.slice(1);
  if (
    !/^apigate_test_[0-9a-f]{32}$/.test(name) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    url.search
  ) {
    throw new Error("Expected a disposable local database");
  }
  const stop = process.env.TEST_POSTGRES_URL ? undefined : startCluster(url);
  url.pathname = "/postgres";
  const admin = new Client({ connectionString: url.href });
  let created = false;
  const cleanup = async (): Promise<void> => {
    try {
      if (created) await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
    } finally {
      await admin.end();
      stop?.();
    }
  };
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    created = true;
    await migrateDatabase(connectionString);
    await migrateDatabase(connectionString); // A repeat release must not recreate triggers.
  } catch (error) {
    await cleanup();
    throw error;
  }
  return cleanup;
}
