// Runs on `pnpm install`. Uses this repository's Git hooks in a clone, and does nothing in a plain source archive.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".git")) {
  try {
    execFileSync("git", ["config", "core.hooksPath", "scripts/githooks"], { stdio: "ignore" });
  } catch {
    console.warn("Git hooks were not enabled. Run `pnpm run lint` before you commit.");
  }
}
