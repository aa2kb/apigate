import type { RouteHandler } from "@hono/zod-openapi";

import { pingDb } from "../../db/ping";
import type * as routes from "../routes";
import type { AppEnv } from "../types";

/** Report readiness and return 503 while the database does not respond. */
export const health: RouteHandler<typeof routes.health, AppEnv> = async (c) => {
  const database = await pingDb(c.var.db);
  return c.json(
    { status: database ? ("ok" as const) : ("degraded" as const), database },
    database ? 200 : 503,
  );
};
