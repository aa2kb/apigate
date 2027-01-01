// The demo tests use this executable in place of a package manager and never contact a server.
import { appendFileSync } from "node:fs";

const args = process.argv.slice(2);
appendFileSync("steps.txt", `${args.join(" ")}\n`);
if (args.includes(process.env.FAIL_STEP ?? "")) {
  console.error("step error");
  console.log("step output");
  process.exitCode = 2;
} else if (args.includes("vitest")) {
  console.log("noise");
  console.log("GET /items/42 200 OK");
  console.log("Access revoked for key");
  if (!process.env.MISSING_EVENT) console.log("GET /items/42 401");
}
