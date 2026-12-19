/** Builds the public release: the server and proxy Worker bundles in dist/, the CLI, the Scalar assets and the docs site in backend/public/. Run from the repo root. */
import { build } from "esbuild";
import { cpSync, mkdirSync } from "node:fs";
import path from "node:path";
import { buildCli } from "../cli/scripts/build.ts";
import { buildDocsSite, PUBLIC_DIR } from "../docs/scripts/build.ts";
import { copyScalarAssets } from "../docs/scripts/scalar/assets.ts";

await buildCli();
for (const [name, entry] of [["server", "backend/worker/index.ts"], ["proxy", "backend/worker/proxy/index.ts"]] as const) {
  await build({
    entryPoints: [entry], outfile: "dist/" + name + ".mjs", bundle: true, format: "esm", platform: "neutral",
    mainFields: ["module", "main"], conditions: ["worker", "browser"], external: ["cloudflare:*", "node:*"],
    define: { "import.meta.env.DEV": "false" },
  });
}
copyScalarAssets();
mkdirSync(path.join(PUBLIC_DIR, "api"), { recursive: true });
cpSync("docs/openapi/openapi.snapshot.json", path.join(PUBLIC_DIR, "api/openapi.json"));
buildDocsSite();
