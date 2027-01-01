import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import { isShippedBundleFile } from "./is-shipped-bundle-file.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
/** One file to copy: absolute source, path relative to the output folder. */
export type AssetCopy = { from: string; to: string };

/** The workspace root's copy wins (both repos list it at the root), then the docs package's own. */
function packageDir(name: string): string {
  return (
    [path.join(ROOT, "node_modules", name), path.join(ROOT, "docs/node_modules", name)].find(
      (dir) => existsSync(dir),
    ) ?? path.join(ROOT, "node_modules", name)
  );
}

function listFiles(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? listFiles(path.join(dir, entry.name), `${prefix}${entry.name}/`)
      : [`${prefix}${entry.name}`],
  );
}

/** Everything /docs needs, with sources resolved from node_modules. */
export function scalarAssetCopies(): AssetCopy[] {
  const browser = path.join(packageDir("@scalar/api-reference"), "dist/browser");
  const bundle = listFiles(browser)
    .filter((file) => isShippedBundleFile(file))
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
