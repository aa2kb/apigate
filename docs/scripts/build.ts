/**
 * Builds the docs site (docs/: Fumadocs guides and CLI reference, Scalar API reference) and copies the static
 * output to backend/public/docs/, so the Worker's static assets serve /docs and /docs/api-reference from the apex (docs/developer-docs.md).
 * backend/public/docs/ is generated and gitignored.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";

import { DOCS_OUT, SITE } from "./output.ts";

export { DOCS_OUT, PUBLIC_DIR } from "./output.ts";
export { docsSiteBuilt } from "./docs-site-built.ts";

/**
 * Runs `next build` in docs/ and replaces public/docs/ with its output. The local app runs this with NODE_ENV set to
 * development, which `next build` refuses.
 */
export function buildDocsSite(outDir = DOCS_OUT): void {
  const run = spawnSync("pnpm", ["run", "build"], {
    cwd: SITE,
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
  });
  if (run.status !== 0) throw new Error(`docs build failed:\n${run.stdout}\n${run.stderr}`);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(path.dirname(outDir), { recursive: true });
  cpSync(path.join(SITE, "out"), outDir, { recursive: true });
}
