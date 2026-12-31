import { createMiddleware } from "hono/factory";
import { createDb } from "../../db/client";
import type { AppEnv } from "../types";

/** Puts a Drizzle client on the context (c.var.db). */
export function withDb() {
  return createMiddleware<AppEnv>(async (c, next) => {
    c.set("db", createDb(c.env.HYPERDRIVE));
    await next();
  });
}
