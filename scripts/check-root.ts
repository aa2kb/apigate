/**
 * Fails when the repo root holds anything outside the standard layout (docs/decisions in the main repo explains it).
 * It reads the Git index, so ignored build output such as node_modules and dist is not a problem.
 * A tool that truly needs a file at the root goes on ALLOWED below, with the reason noted in docs/decisions/.
 */
import { execFileSync } from "node:child_process";

const ALLOWED: ReadonlySet<string> = new Set([
  // folders
  ".github",
  "backend",
  "cli",
  "docs",
  "frontend",
  "scripts",
  // files
  "README.md",
  "LICENSE",
  "NOTICE",
  "package.json",
  "pnpm-workspace.yaml",
  "pnpm-lock.yaml",
  "tsconfig.base.json",
  "tsconfig.json",
  ".gitignore",
  ".gitattributes",
  ".git-blame-ignore-revs",
  // hidden tool configs
  ".oxlintrc.json",
  ".gitleaks.toml",
  ".gitleaksignore",
]);

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const roots = [...new Set(tracked.map((file) => file.replace(/\/.*$/s, "")))];
const extra = roots.filter((name) => !ALLOWED.has(name));
if (extra.length > 0) {
  console.error(`Not in the standard root layout: ${extra.join(", ")}`);
  console.error(
    "Move them into backend/, cli/, docs/, frontend/, scripts/ or .github/, or set the tool's path option.",
  );
  process.exit(1);
}
console.log(`Root layout check passed: ${roots.length} root entries`);
