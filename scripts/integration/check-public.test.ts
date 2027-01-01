import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, it, onTestFinished } from "vitest";

const REPO = path.resolve(import.meta.dirname, "../..");
const REVIEW_LIST = ".github/reviewed.sha256";
const BLOCKED_LIST = ".github/blocked.sha256";

type CommandResult = {
  readonly status: number | null;
  readonly output: string;
};

/** Runs a command in the test repository and returns its exit status and output. */
function runCommand(cwd: string, command: string, args: readonly string[]): CommandResult {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  return { status: result.status, output: result.stdout + result.stderr };
}

/** Runs the public check on the staged files of the test repository. */
function runPublicCheck(cwd: string, flags: readonly string[] = []): CommandResult {
  const script = path.join(REPO, "scripts/check-public.ts");
  return runCommand(cwd, process.execPath, [script, ...flags]);
}

/** Creates a repository with two reviewed files and removes it after the test. */
function createReviewedRepo(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "check-public-"));
  onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  mkdirSync(path.join(dir, ".github"));
  copyFileSync(path.join(REPO, BLOCKED_LIST), path.join(dir, BLOCKED_LIST));
  writeFileSync(path.join(dir, "b.txt"), "b\n");
  writeFileSync(path.join(dir, "a.txt"), "a\n");
  runCommand(dir, "git", ["init", "--quiet"]);
  runCommand(dir, "git", ["add", "."]);
  runPublicCheck(dir, ["--record-review"]);
  runCommand(dir, "git", ["add", REVIEW_LIST]);
  return dir;
}

it("records the list in the format of shasum, sorted by path, and accepts it", () => {
  const dir = createReviewedRepo();
  const lines = readFileSync(path.join(dir, REVIEW_LIST), "utf8").trimEnd().split("\n");
  expect(lines.map((line) => line.split("  ")[1])).toStrictEqual([BLOCKED_LIST, "a.txt", "b.txt"]);
  const shasum = runCommand(dir, "shasum", ["-a", "256", "--check", "--strict", REVIEW_LIST]);
  expect(shasum.status, shasum.output).toBe(0);
  const check = runPublicCheck(dir);
  expect(check.status, check.output).toBe(0);
});

it.each(["# a comment\n", "\n", `${"0".repeat(64)}  extra.txt\n`])(
  "fails when the list has one extra line: %j",
  (line) => {
    const dir = createReviewedRepo();
    appendFileSync(path.join(dir, REVIEW_LIST), line);
    const check = runPublicCheck(dir);
    expect(check.status).toBe(1);
    expect(check.output).toContain("Files differ from the reviewed set");
  },
);

it("fails when a staged file changed after the review", () => {
  const dir = createReviewedRepo();
  writeFileSync(path.join(dir, "a.txt"), "changed\n");
  runCommand(dir, "git", ["add", "a.txt"]);
  expect(runPublicCheck(dir).status).toBe(1);
});

it("refuses a file name that could look like a second line", () => {
  const dir = createReviewedRepo();
  writeFileSync(path.join(dir, "a\nb.txt"), "a\n");
  runCommand(dir, "git", ["add", "."]);
  const check = runPublicCheck(dir, ["--record-review"]);
  expect(check.status).toBe(1);
  expect(check.output).toContain("Control character in a file name");
});

it.each(["src/code.ts", "docs/hosted/index.txt", "ui-registry.json", "app/secret.txt"])(
  "rejects a restricted path %s before recording review",
  (name) => {
    const folder = createReviewedRepo();
    const file = path.join(folder, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, "text");
    runCommand(folder, "git", ["add", name]);
    expect(runPublicCheck(folder, ["--record-review"])).toStrictEqual({
      status: 1,
      output: `Restricted source or asset: b'${name}'\n`,
    });
  },
);

it.each([["react", "bits"].join(" "), ["pika", "icons"].join("-"), "\0"])(
  "refuses restricted source %j even when the working tree is clean",
  (content) => {
    const folder = createReviewedRepo();
    writeFileSync(path.join(folder, "a.txt"), content);
    runCommand(folder, "git", ["add", "a.txt"]);
    writeFileSync(path.join(folder, "a.txt"), "a\n");
    expect(runPublicCheck(folder)).toStrictEqual({
      status: 1,
      output: "Restricted source or asset: b'a.txt'\n",
    });
  },
);

it("rejects a short fingerprint list", () => {
  const folder = createReviewedRepo();
  writeFileSync(path.join(folder, BLOCKED_LIST), "");
  expect(runPublicCheck(folder)).toStrictEqual({
    status: 1,
    output: "Incomplete registry fingerprints\n",
  });
});
