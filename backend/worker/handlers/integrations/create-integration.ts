import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/integrations";
import { recordAudit } from "../../services/audit";
import { createIntegration as saveNewIntegration } from "../../services/integrations/create-integration";
import { getIntegration as findIntegration } from "../../services/integrations/get-integration";
import { toIntegrationDto } from "../../services/integrations/integration-dto";
import type { AppEnv } from "../../types";
import { routerOrigins } from "./router-origins";

/** Create and audit an endpoint, then return the saved route. */
export const createIntegration: RouteHandler<typeof routes.createIntegration, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const input = c.req.valid("json");
  const integration = await saveNewIntegration(db, {
    ...input,
    teamId: team.id,
    createdBy: user.id,
  });
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "integration.created",
    integrationId: integration.id,
    targetId: integration.id,
    metadata: { name: integration.name, connectionId: integration.connectionId },
  });
  const row = await findIntegration(db, team.id, integration.id);
  return c.json(
    toIntegrationDto(row, {
      publicUrl: c.env.PUBLIC_URL,
      gatewayOrigin: (await routerOrigins(c))(row.integration.id),
    }),
    201,
  );
};
