import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

import { describePath } from "./publication/describe-path.ts";
import { stagedFiles } from "./publication/staged-files.ts";
import { verifyConsole } from "./publication/verify-console.ts";

const policy = ".github/reviewed.sha256";
const restrictedPrefixes: readonly string[] = [
  "src/",
  "content/",
  "app/",
  "site/",
  "shared/",
  "docs/hosted/",
  "docs/components/ui/",
];
const forbiddenNames: readonly string[] = ["reactbits", "reui", "pikaicons", "uiregistry"];
const approvedBinary: ReadonlySet<string> = new Set([
  ".github/assets/inventory.gif",
  ".github/assets/inventory.png",
]);
const vendors =
  /(?:\breui\b|@reui|react[ \t\r\n\v\f._/-]*bits|pika[ \t\r\n\v\f._-]*icons|(?:keenthemes|reui)\.io)/iu;

function digest(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function normalizedDigest(bytes: Buffer): string {
  const compact = bytes.toString("latin1").replaceAll(/[ \t\r\n\v\f]+/gu, "");
  return digest(Buffer.from(compact, "latin1"));
}

function readFingerprints(): ReadonlySet<string> {
  const lines = readFileSync(".github/blocked.sha256", "utf8").split(
    /\r\n|[\r\n\v\f\u0085\u2028\u2029]/u,
  );
  if (lines.at(-1) === "") lines.pop();
  const blocked = new Set(lines);
  if (blocked.size < 200 || lines.some((line) => !/^[0-9a-f]{64}$/u.test(line))) {
    throw new Error("Incomplete registry fingerprints");
  }
  return blocked;
}

function isRestricted(name: string, bytes: Buffer, blocked: ReadonlySet<string>): boolean {
  const key = name.replaceAll(/[^a-zA-Z0-9]/gu, "").toLowerCase();
  if (forbiddenNames.some((term) => key.includes(term))) return true;
  if (restrictedPrefixes.some((prefix) => name.startsWith(prefix))) return true;
  const text = bytes.toString("latin1");
  const unixBytes = Buffer.from(text.replaceAll("\r\n", "\n"), "latin1");
  if (
    blocked.has(digest(bytes)) ||
    blocked.has(digest(unixBytes)) ||
    blocked.has(normalizedDigest(bytes))
  ) {
    return true;
  }
  // The policy itself contains the prohibited names as patterns.
  if (name === "scripts/check-public.ts") return false;
  return vendors.test(text) || (bytes.includes(0) && !approvedBinary.has(name));
}

function verifyPublicFiles(): void {
  const blocked = readFingerprints();
  const compiled = new Map<string, Buffer>();
  const reviewed = new Map<string, string>();
  const prefix = "frontend/";
  for (const { name, bytes, pathBytes } of stagedFiles()) {
    if (name.startsWith(prefix) && name !== "frontend/README.md") {
      if (blocked.has(digest(bytes)) || blocked.has(normalizedDigest(bytes))) {
        throw new Error("Restricted fingerprint in compiled output");
      }
      compiled.set(name.slice(prefix.length), bytes);
      continue;
    }
    if (isRestricted(name, bytes, blocked)) {
      throw new Error(`Restricted source or asset: ${describePath(pathBytes)}`);
    }
    if (name !== policy) reviewed.set(name, digest(bytes));
  }
  if (compiled.size > 0) verifyConsole(compiled);
  checkManifest(reviewed);
  console.log(
    "Paid UI check passed for",
    reviewed.size,
    "reviewed files and",
    blocked.size,
    "blocked fingerprints",
  );
}

function checkManifest(reviewed: ReadonlyMap<string, string>): void {
  const lines = Array.from(reviewed, ([name, hash]) => `${hash}  ${name}\n`).join("");
  if (process.argv.length === 3 && process.argv[2] === "--record-review") {
    writeFileSync(policy, lines);
  } else if (!readFileSync(policy).equals(Buffer.from(lines))) {
    throw new Error(
      "Files differ from the reviewed set. Check provenance and update the review list.",
    );
  }
}

try {
  verifyPublicFiles();
} catch (error) {
  if (!(error instanceof Error)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
