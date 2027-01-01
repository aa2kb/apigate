import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/connections";
import { tokenStub } from "../../gateway/token-stub";
import { getCipher } from "../../lib/cipher";
import { recordAudit } from "../../services/audit";
import { toConnectionDto } from "../../services/connections/connection-dto";
import { getConnection } from "../../services/connections/get-connection";
import { updateConnection as patchConnection } from "../../services/connections/update-connection";
import type { AppEnv } from "../../types";

/** Apply a connection patch, reset a disconnected token and audit changed fields. */
export const updateConnection: RouteHandler<typeof routes.updateConnection, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const patch = c.req.valid("json");
  const current = await getConnection(db, team.id, connectionId);
  const { disconnected } = await patchConnection(
    { db, cipher: await getCipher(c.env) },
    current.connection,
    patch,
  );
  if (disconnected) await tokenStub(c.env, connectionId).reset();
  const changed = Object.keys(patch).map((field) =>
    field === "clientSecret" ? "clientSecret (hidden)" : field,
  );
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "connection.updated",
    targetId: connectionId,
    metadata: { name: current.connection.name, connectionId, changed, disconnected },
  });
  return c.json(
    {
      connection: toConnectionDto(await getConnection(db, team.id, connectionId), c.env.PUBLIC_URL),
      disconnected,
    },
    200,
  );
};
