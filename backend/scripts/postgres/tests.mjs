import { spawnSync } from "node:child_process";

// Each file resets the same isolated Postgres database. The Workers test pool
// also reads the inherited worker count, even with file parallelism disabled.
const result = spawnSync(
  process.execPath,
  ["node_modules/vitest/vitest.mjs", "run", "--no-file-parallelism", ...process.argv.slice(2)],
  {
    env: { ...process.env, VITEST_MAX_WORKERS: "1" },
    stdio: "inherit",
  },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
