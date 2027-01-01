import { env } from "cloudflare:workers";

import type { Bindings } from "../types";

/** Verify the extra testing binding before using the backend's full environment. */
export function testBindings(): Bindings {
  if (!("TOKEN_ENCRYPTION_KEY" in env) || typeof env.TOKEN_ENCRYPTION_KEY !== "string") {
    throw new TypeError("Missing test key");
  }
  return { ...env, TOKEN_ENCRYPTION_KEY: env.TOKEN_ENCRYPTION_KEY };
}
