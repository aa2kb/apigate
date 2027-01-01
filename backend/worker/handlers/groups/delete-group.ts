import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/groups";
import { recordAudit } from "../../services/audit";
import { deletePathGroup } from "../../services/path-groups/delete-path-group";
import type { AppEnv } from "../../types";

/** Delete a path rule and record its name and pattern. */
export const deleteGroup: RouteHandler<typeof routes.deleteGroup, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { groupId } = c.req.valid("param");
  const row = await deletePathGroup(db, team.id, groupId);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "group.deleted",
    targetId: groupId,
    metadata: { name: row.name, pattern: row.pattern },
  });
  return c.json({ ok: true as const }, 200);
};
