import { spawnSync } from "node:child_process";
import { stripVTControlCharacters as plain } from "node:util";

const pnpm = (...args) => {
  const result = spawnSync("pnpm", args, { encoding: "utf8" });
  if (result.status !== 0) {
    console.error(result.error?.message ?? result.stderr + result.stdout);
    process.exit(1);
  }
  return plain(result.stdout);
};
console.log("Inventory  /  local test gateway");
pnpm("--dir", "backend", "exec", "void", "prepare");
const log = pnpm(
  "--dir",
  "backend",
  "exec",
  "vitest",
  "run",
  "--project",
  "worker",
  "../cli/tests/cli.test.ts",
  "-t",
  "local inventory demo",
  "--reporter=verbose",
);
const events = log.split("\n").filter((line) => /^(GET \/items\/42 |Access revoked )/.test(line));
if (events.length !== 3) throw new Error("Expected two requests and one key revocation");
for (const event of events) {
  console.log(
    process.stdout.isTTY
      ? "\x1b[" +
          (event.includes("200 OK") ? "92" : event.includes("401") ? "93" : "96") +
          "m" +
          event +
          "\x1b[0m"
      : event,
  );
}
