import { cpSync, mkdirSync } from "node:fs";
import path from "node:path";

/** Builds the public release: the server and proxy Worker bundles in dist/, the CLI, the Scalar assets and the docs site in backend/public/. Run from the repo root. */
import { build } from "esbuild";

import { buildCli } from "../cli/scripts/build.ts";
import { buildDocsSite, PUBLIC_DIR } from "../docs/scripts/build.ts";
import { copyScalarAssets } from "../docs/scripts/scalar/assets.ts";

await buildCli();
for (const [name, entry] of [
  ["server", "backend/worker/index.ts"],
  ["proxy", "backend/worker/proxy/index.ts"],
] as const) {
  await build({
    entryPoints: [entry],
    outfile: `dist/${name}.mjs`,
    bundle: true,
    format: "esm",
    platform: "node",
    mainFields: ["module", "main"],
    conditions: ["workerd", "worker", "browser"],
    external: ["cloudflare:*", "node:*", "pg-native"],
    banner: {
      js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
    },
    define: { "import.meta.env.DEV": "false" },
  });
}
copyScalarAssets();
mkdirSync(path.join(PUBLIC_DIR, "api"), { recursive: true });
cpSync("docs/openapi/openapi.snapshot.json", path.join(PUBLIC_DIR, "api/openapi.json"));
buildDocsSite();
