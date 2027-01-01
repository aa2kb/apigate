import type { Plugin } from "vite";

import { copyScalarAssets } from "./assets.ts";

/** Copies the self-hosted Scalar files into public/ before `vite` (dev) and `vite build` start. */
export function scalarAssets(): Plugin {
  return {
    name: "apigate:scalar-assets",
    buildStart() {
      copyScalarAssets();
    },
  };
}
