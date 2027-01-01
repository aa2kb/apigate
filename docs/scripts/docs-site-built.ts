import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { DOCS_OUT, SITE } from "./output.ts";

/** Check both entry pages and the content source before reusing a build. */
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
