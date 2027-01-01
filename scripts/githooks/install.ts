// Runs on `pnpm install`. Uses this repository's Git hooks in a clone, and does nothing in a plain source archive.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".git")) {
  const result = spawnSync("git", ["config", "core.hooksPath", "scripts/githooks"], {
    stdio: "ignore",
  });
  if (result.error || result.status !== 0) {
    console.warn("Git hooks were not enabled. Run `pnpm run lint` before you commit.");
  }
}
