import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/gateways";
import { recordAudit } from "../../services/audit";
import * as keys from "../../services/gateway-keys";
import type { AppEnv } from "../../types";

/** Delete a team gateway key and audit its removal. */
export const deleteKey: RouteHandler<typeof routes.deleteKey, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { keyId } = c.req.valid("param");
  const row = await keys.deleteGatewayKey(db, team.id, keyId);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "key.deleted",
    integrationId: row.integrationId,
    targetId: keyId,
    metadata: { name: row.name },
  });
  return c.json({ ok: true as const }, 200);
};
