import { mkdtempSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { it, expect } from "vitest";

const repo = path.resolve(import.meta.dirname, "..");

function check(workflow: string) {
  const dir = mkdtempSync(path.join(tmpdir(), "timeouts-"));
  writeFileSync(path.join(dir, "w.yml"), workflow);
  const run = spawnSync(process.execPath, ["scripts/check-timeouts.ts", dir], { cwd: repo, encoding: "utf8" });
  return { ok: run.status === 0, output: run.stdout + run.stderr };
}

it("passes this repo's workflows", () => {
  const run = spawnSync(process.execPath, ["scripts/check-timeouts.ts"], { cwd: repo, encoding: "utf8" });
  expect(run.status, run.stderr).toBe(0);
});

it("accepts 20 minutes, a commented higher limit and reusable-workflow callers", () => {
  const result = check(`jobs:
  a:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - run: |
          echo "timeout-minutes: 1"
  b:
    runs-on: ubuntu-latest
    # Normal runs take 25 minutes.
    timeout-minutes: 30
  c:
    uses: ./.github/workflows/other.yml
`);
  expect(result.ok, result.output).toBe(true);
  expect(result.output).toContain("2 jobs");
});

it("fails a job without a limit, even when a step sets one", () => {
  const result = check(`jobs:
  a:
    runs-on: ubuntu-latest
    steps:
      - run: echo
        timeout-minutes: 5
`);
  expect(result.ok).toBe(false);
  expect(result.output).toContain('job "a" has no timeout-minutes');
});

it("fails a higher limit without a reason and a non-numeric limit", () => {
  const result = check(`jobs:
  a:
    runs-on: ubuntu-latest
    timeout-minutes: 40
  b:
    runs-on: ubuntu-latest
    timeout-minutes: \${{ inputs.minutes }}
`);
  expect(result.ok).toBe(false);
  expect(result.output).toContain('job "a" sets timeout-minutes above 20 without a reason');
  expect(result.output).toContain('job "b" timeout-minutes must be a whole number');
});

it("fails a workflow it cannot read", () => {
  expect(check("jobs: { a: { runs-on: ubuntu-latest } }\n").ok).toBe(false);
});
