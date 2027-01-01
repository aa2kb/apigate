import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/integrations";
import { getTraffic } from "../../services/analytics/get-traffic";
import { getIntegration as findIntegration } from "../../services/integrations/get-integration";
import type { AppEnv } from "../../types";

/** Check team ownership before reading endpoint traffic. */
export const integrationAnalytics: RouteHandler<
  typeof routes.integrationAnalytics,
  AppEnv
> = async (c) => {
  const { integrationId } = c.req.valid("param");
  const { range } = c.req.valid("query");
  await findIntegration(c.var.db, c.var.team.id, integrationId);
  return c.json(await getTraffic(c.env, { teamId: c.var.team.id, integrationId }, { range }), 200);
};
