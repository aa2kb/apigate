import { randomBytes, randomUUID } from "node:crypto";

import { setting } from "./setting.ts";

/** Only a local cluster may host a test run. Never connect to an existing application database. */
export function testDatabase(): string {
  const local = setting(process.env.TEST_POSTGRES_URL);
  const input = new URL(local ?? "postgres://localhost/postgres");
  if (
    input.protocol !== "postgres:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(input.hostname) ||
    input.search ||
    input.hash
  ) {
    throw new Error("Use a loopback postgres:// URL without query options for tests.");
  }
  if (!local) {
    input.hostname = "127.0.0.1";
    input.port = setting(process.env.TEST_POSTGRES_PORT) ?? "5406";
    input.username = "gateway_ci";
    input.password = randomBytes(32).toString("hex");
    if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${input.password}`);
  }
  input.pathname = `/apigate_test_${randomUUID().replaceAll("-", "")}`;
  process.env.APIGATE_TEST_DATABASE = input.href;
  return input.href;
}
