import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/members";
import { forbidden } from "../../lib/forbidden";
import { recordAudit } from "../../services/audit";
import * as members from "../../services/members";
import { hasRole } from "../../services/roles";
import type { AppEnv } from "../../types";

/** Permit members to leave and restrict removal of owners to other owners. */
export const removeMember: RouteHandler<typeof routes.removeMember, AppEnv> = async (c) => {
  const { db, user, team, role } = c.var;
  const { userId } = c.req.valid("param");
  const self = userId === user.id;
  if (!self && !hasRole(role, "admin")) throw forbidden("Only team admins can remove members");
  const people = await members.listMembers(db, team.id);
  const targetRole = people.find((m) => m.userId === userId)?.role;
  if (!self && targetRole === "owner" && role !== "owner") {
    throw forbidden("Only owners can remove an owner");
  }
  await members.removeMember(
    db,
    { teamId: team.id, userId },
    { byAdmin: !self && role !== "owner" },
  );
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: self ? "member.left" : "member.removed",
    targetId: userId,
  });
  return c.json({ ok: true as const }, 200);
};
