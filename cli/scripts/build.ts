import { existsSync } from "node:fs";
import path from "node:path";

/**
 * Bundles the CLI (cli/src/main.ts) into one dependency-free file, backend/public/cli/apigate.mjs, served at /cli/apigate.mjs
 * (docs/cli.md). The file is generated and gitignored; install.sh next to it is committed.
 */
import { build } from "esbuild";

const ROOT = path.resolve(import.meta.dirname, "../..");
/** Generated assets go to the Worker's public folder: backend/public here, public/ at the top of the hosted build (there `void.config.ts` sits at the root). */
const PUBLIC_DIR =
  process.env.APIGATE_PUBLIC_DIR ??
  path.join(ROOT, existsSync(path.join(ROOT, "void.config.ts")) ? "public" : "backend/public");
export const CLI_OUT = path.join(PUBLIC_DIR, "cli/apigate.mjs");

/** Bundles the CLI into one file. */
export async function buildCli(outfile = CLI_OUT): Promise<void> {
  await build({
    entryPoints: [path.join(ROOT, "cli/src/main.ts")],
    outfile,
    bundle: true,
    platform: "node",
    target: "node24",
    format: "esm",
    minify: false,
    logLevel: "silent",
  });
}
