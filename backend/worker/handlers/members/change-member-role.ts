import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/members";
import { recordAudit } from "../../services/audit";
import * as members from "../../services/members";
import type { AppEnv } from "../../types";

/** Change a member’s role and record the new role. */
export const changeMemberRole: RouteHandler<typeof routes.changeMemberRole, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { userId } = c.req.valid("param");
  const { role } = c.req.valid("json");
  await members.setMemberRole(db, { teamId: team.id, userId }, role);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "member.role_changed",
    targetId: userId,
    metadata: { role },
  });
  return c.json({ ok: true as const }, 200);
};
