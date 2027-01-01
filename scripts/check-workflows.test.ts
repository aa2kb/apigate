import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { it, expect, onTestFinished } from "vitest";

const repo = path.resolve(import.meta.dirname, "..");

function checkWorkflow(workflow: string, ...flags: string[]): { ok: boolean; output: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "workflows-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, "w.yml"), workflow);
  const run = spawnSync(process.execPath, ["scripts/check-workflows.ts", ...flags, dir], {
    cwd: repo,
    encoding: "utf8",
  });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
}

it("passes this repo's workflows", () => {
  const run = spawnSync(process.execPath, ["scripts/check-workflows.ts"], {
    cwd: repo,
    encoding: "utf8",
  });
  expect(run.status, run.stderr).toBe(0);
});

it("accepts 5 minutes or less and reusable-workflow callers", () => {
  const result = checkWorkflow(`jobs:
  a:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - run: |
          echo "timeout-minutes: 90"
  b:
    runs-on: ubuntu-latest
    timeout-minutes: 3
  c:
    uses: ./.github/workflows/other.yml
`);
  expect(result.ok, result.output).toBe(true);
  expect(result.output).toContain("2 jobs");
});

it("fails a job without a limit, even when a step sets one", () => {
  const result = checkWorkflow(`jobs:
  a:
    runs-on: ubuntu-latest
    steps:
      - run: echo
        timeout-minutes: 5
`);
  expect(result.ok).toBe(false);
  expect(result.output).toContain('job "a" has no timeout-minutes');
});

it("fails any limit above 5, even with a reason, and a non-numeric limit", () => {
  const result = checkWorkflow(`jobs:
  a:
    runs-on: ubuntu-latest
    # Normal runs take 9 minutes.
    timeout-minutes: 10 # slow build
  b:
    runs-on: ubuntu-latest
    timeout-minutes: \${{ inputs.minutes }}
`);
  expect(result.ok).toBe(false);
  expect(result.output).toContain('job "a" sets timeout-minutes above 5');
  expect(result.output).toContain('job "b" timeout-minutes must be a whole number');
});

it("accepts GitHub-hosted runners and fails Sengi, self-hosted and other labels in every repo", () => {
  const result = checkWorkflow(`jobs:
  a:
    runs-on: ubuntu-latest
    timeout-minutes: 5
  b:
    runs-on: sengi-premium-2-ubuntu-2404
    timeout-minutes: 5
  c:
    runs-on: macos-latest
    timeout-minutes: 5
  d:
    runs-on: [self-hosted, ubuntu-latest]
    timeout-minutes: 5
  e:
    runs-on: windows-2025
    timeout-minutes: 5
  f:
    runs-on: ubuntu-24.04-arm
    timeout-minutes: 5
  g:
    runs-on: self-hosted
    timeout-minutes: 5
`);
  expect(result.ok).toBe(false);
  expect(result.output).not.toContain('job "a"');
  expect(result.output).toContain(
    'job "b" runs on sengi-premium-2-ubuntu-2404; use a GitHub-hosted runner',
  );
  expect(result.output).not.toContain('job "c"');
  expect(result.output).toContain('job "d" runs on [self-hosted, ubuntu-latest]');
  expect(result.output).not.toContain('job "e"');
  expect(result.output).not.toContain('job "f"');
  expect(result.output).toContain('job "g" runs on self-hosted');
});

it("has no private-repo mode any more", () => {
  const result = checkWorkflow(
    `jobs:
  a:
    runs-on: ubuntu-latest
    timeout-minutes: 5
`,
    "--private",
  );
  expect(result.ok).toBe(false);
});

it("fails a workflow it cannot read", () => {
  expect(checkWorkflow("jobs: { a: { runs-on: ubuntu-latest } }\n").ok).toBe(false);
});
