import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/integrations";
import { getIntegration as findIntegration } from "../../services/integrations/get-integration";
import { toIntegrationDto } from "../../services/integrations/integration-dto";
import type { AppEnv } from "../../types";
import { routerOrigins } from "./router-origins";

/** Read one endpoint and resolve its current gateway URL. */
export const getIntegration: RouteHandler<typeof routes.getIntegration, AppEnv> = async (c) => {
  const { integrationId } = c.req.valid("param");
  const row = await findIntegration(c.var.db, c.var.team.id, integrationId);
  return c.json(
    toIntegrationDto(row, {
      publicUrl: c.env.PUBLIC_URL,
      gatewayOrigin: (await routerOrigins(c))(row.integration.id),
    }),
    200,
  );
};
