/**
 * Builds the docs site (docs/: Fumadocs guides and CLI reference, Scalar API reference) and copies the static
 * output to backend/public/docs/, so the Worker's static assets serve /docs and /docs/api-reference from the apex (docs/developer-docs.md).
 * backend/public/docs/ is generated and gitignored.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SITE = path.join(ROOT, "docs");
/** Generated assets go to the Worker's public folder: backend/public here, public/ at the top of the hosted build (there `void.config.ts` sits at the root). */
export const PUBLIC_DIR =
  process.env.APIGATE_PUBLIC_DIR ??
  path.join(ROOT, existsSync(path.join(ROOT, "void.config.ts")) ? "public" : "backend/public");
export const DOCS_OUT = path.join(PUBLIC_DIR, "docs");

export function docsSiteBuilt(outDir = DOCS_OUT): boolean {
  // Never serve a cached operator build as the default release site.
  const marker = path.join(SITE, "generated/.docs-mode");
  if (
    process.env.APIGATE_DOCS_DIR !== undefined ||
    !existsSync(marker) ||
    readFileSync(marker, "utf8") !== "standalone"
  ) {
    return false;
  }
  return (
    existsSync(path.join(outDir, "index.html")) &&
    existsSync(path.join(outDir, "api-reference/index.html"))
  );
}

/** Runs `next build` in docs/ and replaces public/docs/ with its output. */
export function buildDocsSite(outDir = DOCS_OUT): void {
  const run = spawnSync("pnpm", ["run", "build"], {
    cwd: SITE,
    encoding: "utf8",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  });
  if (run.status !== 0) throw new Error(`docs build failed:\n${run.stdout}\n${run.stderr}`);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(path.dirname(outDir), { recursive: true });
  cpSync(path.join(SITE, "out"), outDir, { recursive: true });
}
