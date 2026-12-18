/**
 * Bundles the CLI (cli/main.ts) into one dependency-free file, public/cli/apigate.mjs, served at /cli/apigate.mjs
 * (docs/cli.md). The file is generated and gitignored; install.sh next to it is committed.
 */
import { build } from "esbuild";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
export const CLI_OUT = path.join(ROOT, "public/cli/apigate.mjs");

export async function buildCli(outfile = CLI_OUT): Promise<void> {
  await build({
    entryPoints: [path.join(ROOT, "cli/main.ts")],
    outfile,
    bundle: true,
    platform: "node",
    target: "node24",
    format: "esm",
    minify: false,
    logLevel: "silent",
  });
}
