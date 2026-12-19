import type { RouteHandler } from "@hono/zod-openapi";
import type * as routes from "../routes";
import { listActivity as loadActivity } from "../services/audit";
import type { AppEnv } from "../types";

/** GET /api/teams/{teamId}/activity */
export const listActivity: RouteHandler<typeof routes.listActivity, AppEnv> = async (c) => {
  return c.json(await loadActivity(c.var.db, c.var.team.id, c.req.valid("query")), 200);
};
