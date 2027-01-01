import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/integrations";
import { getIntegration as findIntegration } from "../../services/integrations/get-integration";
import * as preview from "../../services/transform-preview";
import type { AppEnv } from "../../types";

/** Preview request transformations with the current connection. */
export const previewTransform: RouteHandler<typeof routes.previewTransform, AppEnv> = async (c) => {
  const { integrationId } = c.req.valid("param");
  const input = c.req.valid("json");
  const { integration, connection } = await findIntegration(c.var.db, c.var.team.id, integrationId);
  return c.json(preview.previewTransform(input, integration.transform, connection), 200);
};
