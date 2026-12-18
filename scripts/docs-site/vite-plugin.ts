import type { Plugin } from "vite";
import { buildDocsSite, docsSiteBuilt } from "./build.ts";

/**
 * Builds the docs site into public/docs/ before `vite build`. `vite` (dev) builds it only when it is missing,
 * so starting the app stays fast; run `pnpm run docs:build` after changing docs-site/.
 */
export function docsSite(): Plugin {
  let serving = false;
  return {
    name: "apigate:docs-site",
    configResolved(config) {
      serving = config.command === "serve";
    },
    buildStart() {
      if (!serving || !docsSiteBuilt()) buildDocsSite();
    },
  };
}
