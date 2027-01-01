import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { verifyConsole } from "./publication/verify-console.ts";

function reviewFolder(folder: string | undefined): void {
  if (!folder) throw new Error("Flat files only");
  const directory = folder.replace(/(?:\/\.?)+$/u, "") || "/";
  if (lstatSync(directory).isSymbolicLink()) throw new Error("Flat files only");
  const entries = readdirSync(folder, { withFileTypes: true });
  if (entries.some((entry) => !entry.isFile())) throw new Error("Flat files only");
  const files = new Map<string, Buffer>();
  for (const { name } of entries) files.set(name, readFileSync(join(folder, name)));
  verifyConsole(files);
}

try {
  reviewFolder(process.argv[2]);
} catch (error) {
  if (!(error instanceof Error)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
