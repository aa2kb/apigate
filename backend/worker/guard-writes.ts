import type { Context, MiddlewareHandler } from "hono";

import { createProxyApp } from "./proxy/app";
import { readOnly } from "./read-only";
import type { AppEnv } from "./types";
import { writePaused } from "./write-paused";

// The direct router normally records activity in the database. During a
// snapshot, use the same authenticated directory and queue as team domains.
const proxy = createProxyApp();
const LEGACY_ROUTER = /^\/tm_[a-z0-9]{16}\/in_[a-z0-9]{16}\/api\/router(\/|$)/;

const READ_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

// The console signs in with POST /api/onboarding even for returning members.
// The handler independently guards first-time workspace creation.
const WRITELESS_POST =
  /^\/api\/(onboarding|teams\/[^/]+\/(groups\/(preview|suggest)|integrations\/[^/]+\/(identity\/preview|transform-preview)))$/;

async function routeWithoutDatabase(c: Context<AppEnv>): Promise<Response> {
  const { env } = c;
  if (!env.GATEWAY_KV || !env.QUEUE_EVENTS) return writePaused(c);
  return proxy.fetch(c.req.raw, { ...env, GATEWAY_EVENTS: env.QUEUE_EVENTS }, c.executionCtx);
}

/** The answer to a request that may not go on while writes are paused, or null when it may. */
async function answerWhilePaused(c: Context<AppEnv>): Promise<Response | null> {
  const { method, path } = c.req;
  if (LEGACY_ROUTER.test(path)) return routeWithoutDatabase(c);
  if (READ_METHODS.has(method)) return null;
  return method === "POST" && WRITELESS_POST.test(path) ? null : writePaused(c);
}

/** While writes are paused: lets reads through, answers router calls from the directory and refuses the rest. */
export const guardWrites: MiddlewareHandler<AppEnv> = async (c, next) => {
  const answer = readOnly(c.env) ? await answerWhilePaused(c) : null;
  return answer ?? next();
};
