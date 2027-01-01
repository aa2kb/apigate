import type { MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";

import { createDb } from "../../db/client";
import type { AppEnv } from "../types";

/** Puts a Drizzle client on the context (c.var.db). */
export function withDb(): MiddlewareHandler<AppEnv> {
  return createMiddleware<AppEnv>(async (c, next) => {
    c.set("db", createDb(c.env));
    await next();
  });
}
