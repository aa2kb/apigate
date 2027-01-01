import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/analytics";
import { getApiStats } from "../../services/analytics-apis";
import { getGateway } from "../../services/gateways";
import { listPathGroups } from "../../services/path-groups";
import { toRule } from "../../services/path-groups/to-rule";
import type { AppEnv } from "../../types";

/** Group API traffic using the team’s path rules. */
export const listApis: RouteHandler<typeof routes.listApis, AppEnv> = async (c) => {
  const { range, gatewayId, integrationId } = c.req.valid("query");
  if (gatewayId) await getGateway(c.var.db, c.var.team.id, gatewayId);
  const groups = await listPathGroups(c.var.db, c.var.team.id);
  const rules = groups.map((group) => toRule(group));
  return c.json(
    await getApiStats(c.env, { teamId: c.var.team.id, gatewayId, integrationId }, { range, rules }),
    200,
  );
};
