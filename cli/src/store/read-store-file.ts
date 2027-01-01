import { channel } from "node:diagnostics_channel";

import type { ConfigPaths } from "./config-paths.ts";
import { legacyStore } from "./legacy-store.ts";
import { parseStore } from "./parse-store.ts";
import { StoreError } from "./store-error.ts";
import type { Store } from "./store.ts";

/** The file system call that reading needs. It is passed in, so tests can run this against a temporary folder. */
type ReadFs = { readFileSync: (file: string, encoding: "utf8") => string };

function isMissing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function readLegacyStore(paths: ConfigPaths, fs: ReadFs): Store {
  try {
    return legacyStore(JSON.parse(fs.readFileSync(paths.legacy, "utf8")));
  } catch (error) {
    if (!isMissing(error)) {
      channel("apigate.cli.fallback").publish({
        operation: "readLegacy",
        code: error instanceof SyntaxError ? "INVALID_JSON" : "READ_FAILED",
      });
    }
    return { workspaces: {} };
  }
}

/** Reads every saved workspace. Before the first save, an older single login shows as the workspace "default". */
export function readStoreFile(paths: ConfigPaths, fs: ReadFs): Store {
  let text: string;
  try {
    text = fs.readFileSync(paths.file, "utf8");
  } catch (error) {
    if (!isMissing(error)) throw error;
    return readLegacyStore(paths, fs);
  }
  try {
    return parseStore(text);
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    const message = `Cannot read ${paths.file}: ${error.message}. Fix or remove the file.`;
    throw new Error(message, { cause: error });
  }
}
