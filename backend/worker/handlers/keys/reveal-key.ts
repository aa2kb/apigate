import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/gateways";
import { getCipher } from "../../lib/cipher";
import { recordAudit } from "../../services/audit";
import * as keys from "../../services/gateway-keys";
import type { AppEnv } from "../../types";

/** Decrypt a team gateway key and record the copy action. */
export const revealKey: RouteHandler<typeof routes.revealKey, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { keyId } = c.req.valid("param");
  const key = await keys.revealGatewayKey(db, { teamId: team.id, keyId }, await getCipher(c.env));
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "key.copied",
    targetId: keyId,
  });
  return c.json({ key }, 200);
};
