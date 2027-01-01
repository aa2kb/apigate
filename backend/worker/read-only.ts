import type { Context, Next } from "hono";

import { apiError } from "./lib/errors";
import { createProxyApp } from "./proxy/app";
import type { AppEnv, Bindings } from "./types";

/** Backend binding only. Never take this setting from a request. */
export function readOnly(env: Bindings) {
  return env.APIGATE_READ_ONLY === "true";
}

export function writePaused(c: Context<AppEnv>) {
  c.header("Retry-After", "60");
  c.header("Cache-Control", "no-store");
  return c.json(apiError("read_only", "Writes are temporarily paused. Please retry."), 503);
}

// The direct router normally records activity in the database. During a
// snapshot, use the same authenticated directory and queue as team domains.
const proxy = createProxyApp();
const legacy = /^\/tm_[a-z0-9]{16}\/in_[a-z0-9]{16}\/api\/router(\/|$)/;

// The console signs in with POST /api/onboarding even for returning members.
// The handler independently guards first-time workspace creation.
const preview =
  /^\/api\/teams\/[^/]+\/(groups\/(preview|suggest)|integrations\/[^/]+\/(identity\/preview|transform-preview))$/;
export async function guardWrites(c: Context<AppEnv>, next: Next) {
  if (!readOnly(c.env)) return next();
  const { method, path } = c.req;
  if (legacy.test(path)) {
    if (!c.env.GATEWAY_KV || !c.env.QUEUE_EVENTS) return writePaused(c);
    return proxy.fetch(c.req.raw, { ...c.env, GATEWAY_EVENTS: c.env.QUEUE_EVENTS }, c.executionCtx);
  }
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();
  if (method === "POST" && (path === "/api/onboarding" || preview.test(path))) return next();
  return writePaused(c);
}
