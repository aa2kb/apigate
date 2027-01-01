#!/usr/bin/env node
/** Node entry of the `apigate` CLI (bundled to public/cli/apigate.mjs by cli/scripts/build.ts). */
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { configPaths, readStoreFile, writeStoreFile } from "./files.ts";
import { runCli } from "./run.ts";
import type { Io } from "./run.ts";

const paths = configPaths(process.env, homedir());

const io: Io = {
  fetch: (input, init) => fetch(input, init),
  env: process.env,
  out: (text) => void process.stdout.write(text),
  err: (text) => void process.stderr.write(text),
  readConfig: async () => readStoreFile(paths, { readFileSync }),
  writeConfig: async (store) =>
    writeStoreFile(paths, store, { mkdirSync, writeFileSync, renameSync, chmodSync }),
  async readFolderFile() {
    try {
      return readFileSync(path.join(process.cwd(), ".apigate"), "utf8");
    } catch (error) {
      // No file, or `.apigate` is a folder (as in the home folder, which holds ~/.apigate/): no folder selection.
      if (["ENOENT", "EISDIR", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) {
        return undefined;
      }
      throw error;
    }
  },
  async readFile(file) {
    return new Uint8Array(readFileSync(file));
  },
  async writeFile(file, data) {
    writeFileSync(file, data);
  },
  async readStdin() {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString("utf8");
  },
};

process.exitCode = await runCli(process.argv.slice(2), io);
