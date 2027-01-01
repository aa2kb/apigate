import { spawnSync } from "node:child_process";
import { stripVTControlCharacters as plain } from "node:util";

function runPnpm(...args: string[]): string {
  const result = spawnSync("pnpm", args, { encoding: "utf8" });
  if (result.status !== 0) {
    console.error(result.error?.message ?? result.stderr + result.stdout);
    process.exit(1);
  }
  return plain(result.stdout);
}

function eventColor(event: string): string {
  if (event.includes("200 OK")) return "92";
  return event.includes("401") ? "93" : "96";
}

console.log("Inventory  /  local test gateway");
runPnpm("--dir", "backend", "exec", "void", "prepare");
const log = runPnpm(
  "--dir",
  "backend",
  "exec",
  "vitest",
  "run",
  "--project",
  "worker",
  "../cli/tests/integration/demo.test.ts",
  "-t",
  "local inventory demo",
  "--reporter=verbose",
);
const events = log.split("\n").filter((line) => /^(GET \/items\/42 |Access revoked )/.test(line));
if (events.length !== 3) throw new Error("Expected two requests and one key revocation");
for (const event of events) {
  console.log(process.stdout.isTTY ? `\u001B[${eventColor(event)}m${event}\u001B[0m` : event);
}
