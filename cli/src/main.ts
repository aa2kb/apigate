#!/usr/bin/env node
/** Node entry of the `apigate` CLI (bundled to public/cli/apigate.mjs by cli/scripts/build.ts). */
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { buffer } from "node:stream/consumers";

import type { Io } from "./io.ts";
import { runCli } from "./run.ts";
import { configPaths } from "./store/config-paths.ts";
import { readStoreFile } from "./store/read-store-file.ts";
import { writeStoreFile } from "./store/write-store-file.ts";

/** No file, or `.apigate` is a folder (as in the home folder, which holds ~/.apigate/): no folder selection. */
function isMissingFolderFile(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  return error.code === "ENOENT" || error.code === "EISDIR" || error.code === "ENOTDIR";
}

function readFolderFile(): string | undefined {
  try {
    return readFileSync(path.join(process.cwd(), ".apigate"), "utf8");
  } catch (error) {
    if (!isMissingFolderFile(error)) throw error;
    return undefined;
  }
}

const paths = configPaths(process.env, homedir());

const io: Io = {
  fetch: fetch.bind(globalThis),
  env: process.env,
  out: (text) => void process.stdout.write(text),
  err: (text) => void process.stderr.write(text),
  readConfig: () => readStoreFile(paths, { readFileSync }),
  writeConfig: (store) => {
    writeStoreFile(paths, store, { mkdirSync, writeFileSync, renameSync, chmodSync });
  },
  readFolderFile,
  readFile: (file) => new Uint8Array(readFileSync(file)),
  writeFile: (file, data) => {
    writeFileSync(file, data);
  },
  readStdin: async () => {
    const bytes = await buffer(process.stdin);
    return bytes.toString("utf8");
  },
};

process.exitCode = await runCli(process.argv.slice(2), io);
