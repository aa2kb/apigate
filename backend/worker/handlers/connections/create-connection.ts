import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/connections";
import { getCipher } from "../../lib/cipher";
import { recordAudit } from "../../services/audit";
import { toConnectionDto } from "../../services/connections/connection-dto";
import { createConnection as saveNewConnection } from "../../services/connections/create-connection";
import { getConnection } from "../../services/connections/get-connection";
import type { AppEnv } from "../../types";

/** Store a new team connection and record its creator. */
export const createConnection: RouteHandler<typeof routes.createConnection, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const input = c.req.valid("json");
  const connection = await saveNewConnection(
    { db, cipher: await getCipher(c.env) },
    { ...input, teamId: team.id, createdBy: user.id },
  );
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "connection.created",
    targetId: connection.id,
    metadata: { name: connection.name, connectionId: connection.id },
  });
  const saved = await getConnection(db, team.id, connection.id);
  return c.json(toConnectionDto(saved, c.env.PUBLIC_URL), 201);
};
