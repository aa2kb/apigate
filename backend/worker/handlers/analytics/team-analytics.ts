import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/analytics";
import { getTeamSection } from "../../services/analytics/get-team-section";
import { getTeamTraffic } from "../../services/analytics/get-team-traffic";
import { getGateway } from "../../services/gateways";
import type { AppEnv } from "../../types";

/** Read team traffic or a selected section after checking the optional gateway. */
export const teamAnalytics: RouteHandler<typeof routes.teamAnalytics, AppEnv> = async (c) => {
  const { range, gatewayId, section } = c.req.valid("query");
  if (gatewayId) await getGateway(c.var.db, c.var.team.id, gatewayId);
  if (section) {
    return c.json(
      await getTeamSection(c.env, { teamId: c.var.team.id, gatewayId }, { range, section }),
      200,
    );
  }
  return c.json(await getTeamTraffic(c.env, { teamId: c.var.team.id, gatewayId }, { range }), 200);
};
