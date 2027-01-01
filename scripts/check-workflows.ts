/**
 * Checks the jobs of GitHub Actions workflows:
 * - Every job that runs on a runner sets `timeout-minutes` to a whole number of at most 5, with no exceptions.
 *   GitHub's default is 6 hours, so a stuck job would burn minutes for hours. A job that needs longer is made faster
 *   (split into parallel jobs, cached, or limited to the affected checks), never given more time.
 *   A job that calls a reusable workflow (`uses:`) cannot set it; the called workflow sets it on its own jobs.
 * - Every job runs on one GitHub-hosted runner label (`ubuntu-latest` for Linux; `windows-*` and `macos-*` as needed).
 *   Third-party and self-hosted runners (`sengi-*`, `self-hosted`, label lists or expressions) fail, in every repo.
 *
 * Usage: node scripts/check-workflows.ts [workflow folder ...]   (default: .github/workflows)
 * Reads plain block-style YAML, which is how every workflow here is written; anything it cannot read fails the check.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const LIMIT = 5;

type Job = { name: string; keys: Map<string, string>; keyIndent?: number };

const indent = (line: string): number => line.length - line.trimStart().length;
const meaningful = (line: string): boolean =>
  line.trim() !== "" && !line.trimStart().startsWith("#");

function readJob(line: string): Job | undefined {
  const header = /^\s*([\w-]+|"[^"]+"|'[^']+'):\s*(#.*)?$/.exec(line);
  if (!header) return undefined;
  return { name: (header[1] ?? "").replaceAll(/^["']|["']$/g, ""), keys: new Map() };
}

function readJobKey(job: Job, line: string, depth: number): void {
  job.keyIndent ??= depth;
  if (depth !== job.keyIndent) return; // nested content (steps, with:, run: | …)
  const key = /^\s*([\w-]+):\s*(.*)$/.exec(line);
  if (key) job.keys.set(key[1] ?? "", (key[2] ?? "").replace(/\s+#.*$/, "").trim());
}

type JobLine = { depth: number; line: string; number: number };

/** Collect indented job lines, stopping at the next top-level section. */
function jobLines(lines: readonly string[], start: number): JobLine[] {
  const entries: JobLine[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (!meaningful(line)) continue;
    const depth = indent(line);
    if (depth === 0) break; // next top-level key
    entries.push({ depth, line, number: i + 1 });
  }
  return entries;
}

function jobsOf(text: string): Job[] | string {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => /^jobs:\s*(#.*)?$/.test(line));
  if (start === -1) return "no block-style `jobs:` section";
  const jobs: Job[] = [];
  let jobIndent = -1;
  let job: Job | undefined;
  for (const { line, depth, number } of jobLines(lines, start)) {
    if (jobIndent < 0) jobIndent = depth;
    if (depth === jobIndent) {
      const parsed = readJob(line);
      if (!parsed) return `cannot read job line ${number}`;
      job = parsed;
      jobs.push(job);
      continue;
    }
    if (depth < jobIndent) return `unexpected indentation on line ${number}`;
    if (job) readJobKey(job, line, depth);
  }
  return jobs.length > 0 ? jobs : "no jobs found";
}

const GITHUB_HOSTED = /^["']?(ubuntu|windows|macos)-[\w.-]+["']?$/;

function problemsOf(file: string, job: Job): string[] {
  const problems: string[] = [];
  const timeout = job.keys.get("timeout-minutes");
  if (timeout === undefined) {
    problems.push(`${file}: job "${job.name}" has no timeout-minutes (use ${LIMIT})`);
  } else if (!/^\d+$/.test(timeout)) {
    problems.push(`${file}: job "${job.name}" timeout-minutes must be a whole number`);
  } else if (Number(timeout) > LIMIT) {
    problems.push(
      `${file}: job "${job.name}" sets timeout-minutes above ${LIMIT}; make the job faster instead`,
    );
  }
  const runner = job.keys.get("runs-on") ?? "";
  if (!GITHUB_HOSTED.test(runner)) {
    problems.push(
      `${file}: job "${job.name}" runs on ${runner || "nothing"}; use a GitHub-hosted runner such as ubuntu-latest`,
    );
  }
  return problems;
}

function checkWorkflows(dirs: readonly string[]): void {
  const problems: string[] = [];
  let checked = 0;
  if (
    dirs.length === 0 &&
    existsSync(".github/workflows") &&
    readdirSync(".github/workflows").length > 0
  ) {
    throw new Error("Run checks locally. This repository has no workflows.");
  }
  for (const dir of dirs) {
    for (const name of readdirSync(dir)
      .filter((file) => /\.ya?ml$/.test(file))
      .toSorted()) {
      const file = join(dir, name);
      const jobs = jobsOf(readFileSync(file, "utf8"));
      if (typeof jobs === "string") {
        problems.push(`${file}: ${jobs}`);
        continue;
      }
      for (const job of jobs.filter((each) => each.keys.has("runs-on"))) {
        checked++;
        problems.push(...problemsOf(file, job));
      }
    }
  }
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log(
    `Workflow check passed: ${checked} jobs set timeout-minutes of at most ${LIMIT} and run on GitHub-hosted runners`,
  );
}

checkWorkflows(process.argv.slice(2));
