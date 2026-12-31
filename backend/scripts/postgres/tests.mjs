import { spawn } from "node:child_process";
import { once } from "node:events";

// Each shard starts its own local cluster. Files sharing a cluster still run serially.
const count = process.env.GITHUB_ACTIONS && !process.env.TEST_POSTGRES_URL ? 3 : 1;
const results = await Promise.all(Array.from({ length: count }, async (_, i) => {
  const args = ["run", ...process.argv.slice(2)];
  const env = { ...process.env };
  if (count > 1) {
    args.push("--shard=" + (i + 1) + "/" + count);
    env.TEST_POSTGRES_PORT = String(5406 + i);
  }
  const runner = spawn(process.execPath, ["node_modules/vitest/vitest.mjs", ...args], { env, stdio: "inherit" });
  const [code] = await once(runner, "exit");
  return code;
}));
if (results.some(code => code !== 0)) process.exitCode = 1;
