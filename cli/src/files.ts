/**
 * Where the CLI keeps its sign-ins and how it reads and writes them. File system calls are passed in, so tests can
 * run this against a temporary folder.
 */
import { channel } from "node:diagnostics_channel";
import path from "node:path";

import { formatStore, fromLegacy, parseStore, StoreError } from "./store.ts";
import type { Store } from "./store.ts";

export type ConfigPaths = { dir: string; file: string; legacy: string };

/** `~/.apigate/config.yaml` (APIGATE_HOME moves the folder). The older single login stays where it was and is never changed. */
export function configPaths(env: Record<string, string | undefined>, home: string): ConfigPaths {
  const dir = env.APIGATE_HOME || path.join(home, ".apigate");
  const legacyDir = env.XDG_CONFIG_HOME || path.join(home, ".config");
  return {
    dir,
    file: path.join(dir, "config.yaml"),
    legacy: path.join(legacyDir, "apigate", "config.json"),
  };
}

function missing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

/** Reads every saved workspace. Before the first save, an older single login shows as the workspace "default". */
export function readStoreFile(
  paths: ConfigPaths,
  fs: { readFileSync(file: string, encoding: "utf8"): string },
): Store {
  let text: string;
  try {
    text = fs.readFileSync(paths.file, "utf8");
  } catch (error) {
    if (!missing(error)) throw error;
    try {
      return fromLegacy(JSON.parse(fs.readFileSync(paths.legacy, "utf8")));
    } catch (legacyError) {
      if (!missing(legacyError)) {
        channel("apigate.cli.fallback").publish({
          operation: "readLegacy",
          code: legacyError instanceof SyntaxError ? "INVALID_JSON" : "READ_FAILED",
        });
      }
      return { workspaces: {} };
    }
  }
  try {
    return parseStore(text);
  } catch (error) {
    if (error instanceof StoreError) {
      throw new Error(`Cannot read ${paths.file}: ${error.message}. Fix or remove the file.`);
    }
    throw error;
  }
}

type WriteFs = {
  mkdirSync(dir: string, options: { recursive: true; mode: number }): unknown;
  writeFileSync(file: string, data: string, options: { mode: number }): void;
  renameSync(from: string, to: string): void;
  chmodSync(file: string, mode: number): void;
};

/** Saves every workspace at once: file 600, written beside the file first so a crash never leaves half a file. */
export function writeStoreFile(paths: ConfigPaths, store: Store, fs: WriteFs): void {
  // A folder the CLI creates is 700. An existing folder (APIGATE_HOME may name a shared one) keeps its mode.
  fs.mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
  const temp = `${paths.file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, formatStore(store), { mode: 0o600 });
  fs.chmodSync(temp, 0o600);
  fs.renameSync(temp, paths.file);
}
