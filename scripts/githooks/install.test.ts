import { execFileSync, spawnSync } from "node:child_process";
import type { SpawnSyncReturns } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

function checkout(): string {
  const folder = mkdtempSync(join(tmpdir(), "hooks-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

it("skips archives and reports an unusable Git directory without revealing the path", () => {
  const cwd = checkout();
  const script = join(import.meta.dirname, "install.mjs");
  const install = (): SpawnSyncReturns<string> =>
    spawnSync(process.execPath, [script], { cwd, encoding: "utf8" });
  expect(install().stderr).toBe("");
  mkdirSync(join(cwd, ".git"));
  const result = install();
  expect(result.status).toBe(0);
  expect(result.stderr).toBe(
    "Git hooks were not enabled. Run `pnpm run lint` before you commit.\n",
  );
});

it("sets the hooks directory for this checkout", () => {
  const cwd = checkout();
  execFileSync("git", ["init", "--quiet"], { cwd });
  execFileSync(process.execPath, [join(import.meta.dirname, "install.mjs")], { cwd });
  const hooks = execFileSync("git", ["config", "--local", "core.hooksPath"], { cwd });
  expect(hooks.toString().trim()).toBe("scripts/githooks");
});
