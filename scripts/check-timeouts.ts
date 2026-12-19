/**
 * Fails when a GitHub Actions job that runs on a runner has no `timeout-minutes`.
 * GitHub's default is 6 hours, so a stuck job would burn minutes for hours. The rule is 20 minutes;
 * a job whose normal runs need more may set a higher value with the reason in a comment on that line or the one above.
 * A job that calls a reusable workflow (`uses:`) cannot set it; the called workflow sets it on its own jobs.
 *
 * Usage: node scripts/check-timeouts.ts [workflow folder ...]   (default: .github/workflows)
 * Reads plain block-style YAML, which is how every workflow here is written; anything it cannot read fails the check.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const LIMIT = 20;

type Job = { name: string; keys: Map<string, { value: string; commented: boolean }> };

const indent = (line: string) => line.length - line.trimStart().length;
const meaningful = (line: string) => line.trim() !== "" && !line.trimStart().startsWith("#");

function jobsOf(text: string): Job[] | string {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => /^jobs:\s*(#.*)?$/.test(line));
  if (start < 0) return "no block-style `jobs:` section";
  const jobs: Job[] = [];
  let jobIndent = -1;
  let keyIndent = -1;
  let job: Job | undefined;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!meaningful(line)) continue;
    const depth = indent(line);
    if (depth === 0) break; // next top-level key
    if (jobIndent < 0) jobIndent = depth;
    if (depth === jobIndent) {
      const header = /^\s*([\w-]+|"[^"]+"|'[^']+'):\s*(#.*)?$/.exec(line);
      if (!header) return `cannot read job line ${i + 1}`;
      job = { name: header[1].replace(/^["']|["']$/g, ""), keys: new Map() };
      jobs.push(job);
      keyIndent = -1;
      continue;
    }
    if (depth < jobIndent) return `unexpected indentation on line ${i + 1}`;
    if (keyIndent < 0) keyIndent = depth;
    if (depth !== keyIndent || !job) continue; // nested content (steps, with:, run: | …)
    const key = /^\s*([\w-]+):\s*(.*)$/.exec(line);
    if (!key) continue;
    const value = key[2].replace(/\s+#.*$/, "").trim();
    const commented = /\s#/.test(key[2]) || lines[i - 1]?.trimStart().startsWith("#") === true;
    job.keys.set(key[1], { value, commented });
  }
  return jobs.length > 0 ? jobs : "no jobs found";
}

const dirs = process.argv.length > 2 ? process.argv.slice(2) : [".github/workflows"];
const problems: string[] = [];
let checked = 0;
for (const dir of dirs) {
  for (const name of readdirSync(dir).filter((file) => /\.ya?ml$/.test(file)).sort()) {
    const file = join(dir, name);
    const jobs = jobsOf(readFileSync(file, "utf8"));
    if (typeof jobs === "string") {
      problems.push(`${file}: ${jobs}`);
      continue;
    }
    for (const job of jobs) {
      if (!job.keys.has("runs-on")) continue;
      checked++;
      const timeout = job.keys.get("timeout-minutes");
      if (!timeout) problems.push(`${file}: job "${job.name}" has no timeout-minutes (use ${LIMIT})`);
      else if (!/^\d+$/.test(timeout.value)) problems.push(`${file}: job "${job.name}" timeout-minutes must be a whole number`);
      else if (Number(timeout.value) > LIMIT && !timeout.commented)
        problems.push(`${file}: job "${job.name}" sets timeout-minutes above ${LIMIT} without a reason in a comment`);
    }
  }
}
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Job timeout check passed: ${checked} jobs set timeout-minutes`);
