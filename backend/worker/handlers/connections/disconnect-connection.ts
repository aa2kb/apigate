import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/connections";
import { tokenStub } from "../../gateway/token-stub";
import { conflict } from "../../lib/conflict";
import { isStaticProvider } from "../../providers/static-provider";
import { recordAudit } from "../../services/audit";
import { toConnectionDto } from "../../services/connections/connection-dto";
import { endSignIn } from "../../services/connections/end-sign-in";
import { getConnection } from "../../services/connections/get-connection";
import type { AppEnv } from "../../types";

/** End OAuth sign-in and record the disconnect for this team. */
export const disconnectConnection: RouteHandler<
  typeof routes.disconnectConnection,
  AppEnv
> = async (c) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const { connection } = await getConnection(db, team.id, connectionId);
  if (isStaticProvider(connection.provider)) {
    throw conflict(
      "This connection has no sign-in to disconnect. Delete it, or update its secret to rotate it.",
    );
  }
  await endSignIn(db, connection);
  await tokenStub(c.env, connectionId).reset();
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "connection.disconnected",
    targetId: connectionId,
    metadata: { name: connection.name, connectionId },
  });
  const saved = await getConnection(db, team.id, connectionId);
  return c.json(toConnectionDto(saved, c.env.PUBLIC_URL), 200);
};
