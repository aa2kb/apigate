import { isUtf8 } from "node:buffer";
import { execFileSync } from "node:child_process";

import { describePath } from "./describe-path.ts";

type StagedFile = { name: string; bytes: Buffer; pathBytes: Buffer };

function parseEntry(row: string): StagedFile {
  const separator = row.indexOf("\t");
  const header = row.slice(0, separator);
  const nameBytes = Buffer.from(row.slice(separator + 1), "latin1");
  const match = /^100(?:644|755) ([0-9a-f]+) 0$/u.exec(header);
  const oid = match?.[1];
  if (!oid || separator === -1) throw new Error("Unexpected link or index conflict");
  const del = 127;
  if (nameBytes.some((byte) => byte < 32 || byte === del)) {
    throw new Error(`Control character in a file name: ${describePath(nameBytes)}`);
  }
  if (!isUtf8(nameBytes)) throw new Error("Invalid UTF-8 path");
  const bytes = execFileSync("git", ["cat-file", "blob", oid], { maxBuffer: Infinity });
  return { name: nameBytes.toString("utf8"), bytes, pathBytes: nameBytes };
}

/** Read the index without following links or local edits.
 * @yields {StagedFile} Staged file names and bytes in Git order.
 */
export function* stagedFiles(): Generator<StagedFile> {
  const listing = execFileSync("git", ["ls-files", "--stage", "-z"], { maxBuffer: Infinity });
  for (const row of listing.toString("latin1").split("\0")) {
    if (row !== "") yield parseEntry(row);
  }
}
