import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/identity";
import { eraseUser } from "../../services/user-profiles/erase-user";
import type { AppEnv } from "../../types";

/** Erase an observed profile within the current team. */
export const usersDelete: RouteHandler<typeof routes.usersDelete, AppEnv> = async (c) => {
  await eraseUser(c.var.db, {
    teamId: c.var.team.id,
    actorUserId: c.var.user.id,
    profileId: c.req.valid("param").profileId,
  });
  return c.json({ ok: true as const }, 200);
};
