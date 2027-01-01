import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/integrations";
import { recordAudit } from "../../services/audit";
import { deleteIntegration as removeIntegration } from "../../services/integrations/delete-integration";
import { getIntegration as findIntegration } from "../../services/integrations/get-integration";
import type { AppEnv } from "../../types";

/** Delete an endpoint from the team and record its former name. */
export const deleteIntegration: RouteHandler<typeof routes.deleteIntegration, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const { integrationId } = c.req.valid("param");
  const { integration } = await findIntegration(db, team.id, integrationId);
  await removeIntegration(db, integrationId);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "integration.deleted",
    integrationId,
    targetId: integrationId,
    metadata: { name: integration.name },
  });
  return c.json({ ok: true as const }, 200);
};
