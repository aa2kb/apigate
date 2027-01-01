import type { Context, Next } from "hono";

import { readOnly } from "../read-only";
import type { AppEnv } from "../types";
import { refreshDirectory } from "./refresh-directory";

const WRITE_METHODS: ReadonlySet<string> = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function changesSettings(c: Context<AppEnv>): boolean {
  const { req } = c;
  if (req.path.endsWith("/api/callback")) return true;
  // The user is only known after a signed-in route has run.
  const user: unknown = c.get("user");
  return Boolean(user) && req.path.startsWith("/api/") && WRITE_METHODS.has(req.method);
}

/**
 * Covers control-plane mutations including cascades, OAuth callbacks and onboarding.
 * Proxy calls and ordinary reads never cause a refresh.
 */
export async function publishChanges(c: Context<AppEnv>, next: Next): Promise<void> {
  if (readOnly(c.env)) return next();
  try {
    await next();
  } finally {
    if (changesSettings(c) && c.env.GATEWAY_KV) c.executionCtx.waitUntil(refreshDirectory(c.env));
  }
}
