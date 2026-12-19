#!/usr/bin/env node
/** Node entry of the `apigate` CLI (bundled to public/cli/apigate.mjs by cli/scripts/build.ts). */
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { runCli, type Config, type Io } from "./run.ts";

const configFile = path.join(process.env.XDG_CONFIG_HOME ?? path.join(homedir(), ".config"), "apigate", "config.json");

const io: Io = {
  fetch: (input, init) => fetch(input, init),
  env: process.env,
  out: (text) => void process.stdout.write(text),
  err: (text) => void process.stderr.write(text),
  async readConfig() {
    try {
      return JSON.parse(readFileSync(configFile, "utf8")) as Config;
    } catch {
      return {};
    }
  },
  async writeConfig(config) {
    mkdirSync(path.dirname(configFile), { recursive: true, mode: 0o700 });
    writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
    chmodSync(configFile, 0o600);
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
