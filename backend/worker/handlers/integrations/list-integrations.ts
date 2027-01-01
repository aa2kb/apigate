import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/integrations";
import { listIntegrations as readIntegrations } from "../../services/integrations";
import { toIntegrationDto } from "../../services/integrations/integration-dto";
import type { AppEnv } from "../../types";
import { routerOrigins } from "./router-origins";

/** List the team’s endpoints with their assigned gateway origins. */
export const listIntegrations: RouteHandler<typeof routes.listIntegrations, AppEnv> = async (c) => {
  const rows = await readIntegrations(c.var.db, c.var.team.id);
  const origin = await routerOrigins(c);
  return c.json(
    rows.map((row) =>
      toIntegrationDto(row, {
        publicUrl: c.env.PUBLIC_URL,
        gatewayOrigin: origin(row.integration.id),
      }),
    ),
    200,
  );
};
