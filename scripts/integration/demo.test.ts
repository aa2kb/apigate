import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

const firstStep = "--dir backend exec void prepare\n";
const secondStep =
  "--dir backend exec vitest run --project worker ../cli/tests/integration/demo.test.ts -t local inventory demo --reporter=verbose\n";
const title = "Inventory  /  local test gateway\n";

function runDemo(settings: Readonly<Record<string, string>>): {
  status: number | null;
  stdout: string;
  stderr: string;
  steps: string;
} {
  const cwd = mkdtempSync(join(tmpdir(), "gateway-demo-"));
  onTestFinished(() => rmSync(cwd, { force: true, recursive: true }));
  writeFileSync(join(cwd, "pnpm"), '#!/bin/sh\nexec node "$DEMO_FIXTURE" "$@"\n', { mode: 0o755 });
  const env = {
    ...process.env,
    ...settings,
    PATH: `${cwd}:${process.env.PATH ?? ""}`,
    DEMO_FIXTURE: join(import.meta.dirname, "demo-command.ts"),
  };
  const script = join(import.meta.dirname, "../demo.ts");
  const { status, stdout, stderr } = spawnSync(process.execPath, [script], {
    cwd,
    env,
    encoding: "utf8",
  });
  const steps = readFileSync(join(cwd, "steps.txt"), "utf8");
  return { status, stdout, stderr, steps };
}

it("prints the inventory requests in order after preparation", () => {
  expect(runDemo({})).toStrictEqual({
    status: 0,
    stdout: `${title}GET /items/42 200 OK\nAccess revoked for key\nGET /items/42 401\n`,
    stderr: "",
    steps: firstStep + secondStep,
  });
});
it.each(["void", "vitest"])("stops at a failed %s step", (step) => {
  const steps = step === "void" ? firstStep : firstStep + secondStep;
  expect(runDemo({ FAIL_STEP: step })).toStrictEqual({
    status: 1,
    stdout: title,
    stderr: "step error\nstep output\n\n",
    steps,
  });
});
it("fails if any request is missing", () => {
  const demo = runDemo({ MISSING_EVENT: "yes" });
  expect(demo.status).toBe(1);
  expect(demo.stderr).toContain("Expected two requests and one key revocation");
});
