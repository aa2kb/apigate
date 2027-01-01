import type { Plugin } from "vite";

import { buildCli } from "./build.ts";

/** Bundles the CLI into public/cli/ before `vite` (dev) and `vite build` start. */
export function cliAsset(): Plugin {
  return {
    name: "apigate:cli-asset",
    async buildStart() {
      await buildCli();
    },
  };
}
