import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../api/analytics";
import { getApiStats } from "../services/analytics-apis";
import { getRequestLogs } from "../services/analytics-logs";
import { getLogSection } from "../services/analytics-logs/get-log-section";
import { getTeamSection } from "../services/analytics/get-team-section";
import { getTeamTraffic } from "../services/analytics/get-team-traffic";
import { getGateway } from "../services/gateways";
import { getNetworkMap } from "../services/network-map";
import { listPathGroups } from "../services/path-groups";
import { toRule } from "../services/path-groups/to-rule";
import type { AppEnv } from "../types";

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

export const networkMap: RouteHandler<typeof routes.networkMap, AppEnv> = async (c) => {
  const { range } = c.req.valid("query");
  return c.json(await getNetworkMap({ db: c.var.db, env: c.env }, c.var.team, range), 200);
};

export const listApis: RouteHandler<typeof routes.listApis, AppEnv> = async (c) => {
  const { range, gatewayId, integrationId } = c.req.valid("query");
  if (gatewayId) await getGateway(c.var.db, c.var.team.id, gatewayId);
  const rules = (await listPathGroups(c.var.db, c.var.team.id)).map(toRule);
  return c.json(
    await getApiStats(c.env, { teamId: c.var.team.id, gatewayId, integrationId }, { range, rules }),
    200,
  );
};

export const listLogs: RouteHandler<typeof routes.listLogs, AppEnv> = async (c) => {
  const { range, gatewayId, integrationId, status, method, q, limit, section } =
    c.req.valid("query");
  if (gatewayId) await getGateway(c.var.db, c.var.team.id, gatewayId);
  if (section) {
    return c.json(
      await getLogSection(
        c.env,
        { teamId: c.var.team.id, gatewayId, integrationId },
        { range, filter: { status, method, q }, section, limit },
      ),
      200,
    );
  }
  return c.json(
    await getRequestLogs(
      c.env,
      { teamId: c.var.team.id, gatewayId, integrationId },
      { range, filter: { status, method, q }, limit },
    ),
    200,
  );
};
