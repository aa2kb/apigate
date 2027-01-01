/**
 * Self-hosted Scalar API reference: copies the Scalar browser bundle and the Geist font from node_modules into
 * backend/public/assets/scalar/ so /docs loads nothing from Scalar's CDN (docs/api-docs.md). The folder is generated and gitignored.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../../..");
/** Generated assets go to the Worker's public folder: backend/public here, public/ at the top of the hosted build (there `void.config.ts` sits at the root). */
const PUBLIC_DIR =
  process.env.APIGATE_PUBLIC_DIR ??
  path.join(ROOT, existsSync(path.join(ROOT, "void.config.ts")) ? "public" : "backend/public");
export const SCALAR_OUT_DIR = path.join(PUBLIC_DIR, "assets/scalar");

/** One file to copy: absolute source, path relative to the output folder. */
export type AssetCopy = { from: string; to: string };

/** Bundle files worth shipping: the ESM entry and its lazy chunks, never source maps. */
export function isShippedBundleFile(relativePath: string): boolean {
  return (
    relativePath.endsWith(".js") &&
    (relativePath === "standalone.esm.js" || relativePath.startsWith("chunks/"))
  );
}

/** The workspace root's copy wins (both repos list it at the root), then the docs package's own. */
function packageDir(name: string): string {
  return (
    [path.join(ROOT, "node_modules", name), path.join(ROOT, "docs/node_modules", name)].find(
      (dir) => existsSync(dir),
    ) ?? path.join(ROOT, "node_modules", name)
  );
}

function listFiles(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? listFiles(path.join(dir, e.name), `${prefix}${e.name}/`)
      : [`${prefix}${e.name}`],
  );
}

/** Everything /docs needs, with sources resolved from node_modules. */
export function scalarAssetCopies(): AssetCopy[] {
  const browser = path.join(packageDir("@scalar/api-reference"), "dist/browser");
  const bundle = listFiles(browser)
    .filter(isShippedBundleFile)
    .map((file) => ({ from: path.join(browser, file), to: file }));
  const font = {
    from: path.join(
      packageDir("@fontsource-variable/geist"),
      "files/geist-latin-wght-normal.woff2",
    ),
    to: "geist.woff2",
  };
  return [...bundle, font];
}

/** Replaces public/assets/scalar/ with a fresh copy. Returns the number of files written. */
export function copyScalarAssets(outDir = SCALAR_OUT_DIR, copies = scalarAssetCopies()): number {
  rmSync(outDir, { recursive: true, force: true });
  for (const { from, to } of copies) {
    mkdirSync(path.dirname(path.join(outDir, to)), { recursive: true });
    cpSync(from, path.join(outDir, to));
  }
  return copies.length;
}
