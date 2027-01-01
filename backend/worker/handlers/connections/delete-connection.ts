import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/connections";
import { tokenStub } from "../../gateway/token-stub";
import { recordAudit } from "../../services/audit";
import { deleteConnection as removeConnection } from "../../services/connections/delete-connection";
import { getConnection } from "../../services/connections/get-connection";
import type { AppEnv } from "../../types";

/** Remove a team connection and reset the token manager. */
export const deleteConnection: RouteHandler<typeof routes.deleteConnection, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const { connection } = await getConnection(db, team.id, connectionId);
  await removeConnection(db, connectionId);
  await tokenStub(c.env, connectionId).reset();
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "connection.deleted",
    targetId: connectionId,
    metadata: { name: connection.name, connectionId },
  });
  return c.json({ ok: true as const }, 200);
};
