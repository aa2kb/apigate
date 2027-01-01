import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/gateways";
import { getCipher } from "../../lib/cipher";
import { recordAudit } from "../../services/audit";
import * as keys from "../../services/gateway-keys";
import type { AppEnv } from "../../types";

/** Issue and audit a new team gateway key. */
export const createKey: RouteHandler<typeof routes.createKey, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const input = c.req.valid("json");
  const { key, record } = await keys.createGatewayKey(
    db,
    {
      teamId: team.id,
      name: input.name,
      integrationId: input.integrationId,
      expiresAt: input.expiresAt,
      createdBy: user.id,
    },
    await getCipher(c.env),
  );
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "key.created",
    integrationId: record.integrationId,
    targetId: record.id,
    metadata: { name: record.name },
  });
  return c.json({ key, record: keys.toKeyDto(record) }, 201);
};
