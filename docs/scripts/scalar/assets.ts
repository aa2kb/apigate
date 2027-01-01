/**
 * Self-hosted Scalar API reference: copies the Scalar browser bundle and the Geist font from node_modules into
 * backend/public/assets/scalar/ so /docs loads nothing from Scalar's CDN (docs/api-docs.md). The folder is generated and gitignored.
 */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";

import { PUBLIC_DIR } from "../output.ts";
import { scalarAssetCopies } from "./asset-copies.ts";

export { scalarAssetCopies } from "./asset-copies.ts";
export type { AssetCopy } from "./asset-copies.ts";
export { isShippedBundleFile } from "./is-shipped-bundle-file.ts";
export const SCALAR_OUT_DIR = path.join(PUBLIC_DIR, "assets/scalar");

/** Replaces public/assets/scalar/ with a fresh copy. Returns the number of files written. */
export function copyScalarAssets(outDir = SCALAR_OUT_DIR, copies = scalarAssetCopies()): number {
  rmSync(outDir, { recursive: true, force: true });
  for (const { from, to } of copies) {
    mkdirSync(path.dirname(path.join(outDir, to)), { recursive: true });
    cpSync(from, path.join(outDir, to));
  }
  return copies.length;
}
