import { build } from "esbuild";
import { cpSync } from "node:fs";
import { buildCli } from "./cli/build.ts";
import { buildDocsSite } from "./docs-site/build.ts";
import { copyScalarAssets } from "./scalar/assets.ts";

await buildCli();
for (const [name, entry] of [["server", "worker/index.ts"], ["proxy", "worker/proxy/index.ts"]] as const) {
  await build({
    entryPoints: [entry], outfile: "dist/" + name + ".mjs", bundle: true, format: "esm", platform: "neutral",
    mainFields: ["module", "main"], conditions: ["worker", "browser"], external: ["cloudflare:*", "node:*"],
    define: { "import.meta.env.DEV": "false" },
  });
}
copyScalarAssets();
cpSync("worker/openapi.snapshot.json", "public/api/openapi.json");
buildDocsSite();
