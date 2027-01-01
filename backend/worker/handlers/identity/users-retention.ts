import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/identity";
import { setRetention } from "../../services/user-profiles/set-retention";
import type { AppEnv } from "../../types";

/** Update how long a team keeps user history. */
export const usersRetention: RouteHandler<typeof routes.usersRetention, AppEnv> = async (c) => {
  await setRetention(c.var.db, {
    teamId: c.var.team.id,
    actorUserId: c.var.user.id,
    days: c.req.valid("json").days,
  });
  return c.json({ ok: true as const }, 200);
};
