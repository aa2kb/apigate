import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/integrations";
import { tokenStub } from "../../gateway/token-stub";
import { recordAudit } from "../../services/audit";
import { getIntegration as findIntegration } from "../../services/integrations/get-integration";
import { toIntegrationDto } from "../../services/integrations/integration-dto";
import { ruleCounts } from "../../services/integrations/rule-counts";
import { updateIntegration as patchIntegration } from "../../services/integrations/update-integration";
import type { AppEnv } from "../../types";
import { routerOrigins } from "./router-origins";

/** Apply endpoint edits, reset changed rate limits and audit the changed fields. */
export const updateIntegration: RouteHandler<typeof routes.updateIntegration, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const { integrationId } = c.req.valid("param");
  const patch = c.req.valid("json");
  const current = await findIntegration(db, team.id, integrationId);
  await patchIntegration(db, current.integration, patch);
  if (patch.rateLimitPerMinute !== undefined) await tokenStub(c.env, `rl:${integrationId}`).reset();
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "integration.updated",
    integrationId,
    targetId: integrationId,
    metadata: {
      changed: Object.keys(patch),
      ...(patch.transform && { rules: ruleCounts(patch.transform) }),
    },
  });
  const row = await findIntegration(db, team.id, integrationId);
  return c.json(
    toIntegrationDto(row, {
      publicUrl: c.env.PUBLIC_URL,
      gatewayOrigin: (await routerOrigins(c))(row.integration.id),
    }),
    200,
  );
};
