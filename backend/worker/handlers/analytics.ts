import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../routes";
import * as analytics from "../services/analytics";
import { apiStats } from "../services/analytics-apis";
import { logSection, requestLogs } from "../services/analytics-logs";
import { getGateway } from "../services/gateways";
import { networkMap as loadNetworkMap } from "../services/network-map";
import { listPathGroups, toRule } from "../services/path-groups";
import type { AppEnv } from "../types";

export const teamAnalytics: RouteHandler<typeof routes.teamAnalytics, AppEnv> = async (c) => {
  const { range, gatewayId, section } = c.req.valid("query");
  if (gatewayId) await getGateway(c.var.db, c.var.team.id, gatewayId);
  if (section) {
    return c.json(
      await analytics.teamSection(c.env, { teamId: c.var.team.id, gatewayId }, range, section),
      200,
    );
  }
  return c.json(
    await analytics.teamAnalytics(c.env, c.var.team.id, range, Date.now(), fetch, gatewayId),
    200,
  );
};

export const networkMap: RouteHandler<typeof routes.networkMap, AppEnv> = async (c) => {
  const { range } = c.req.valid("query");
  return c.json(await loadNetworkMap(c.env, c.var.db, c.var.team, range), 200);
};

export const listApis: RouteHandler<typeof routes.listApis, AppEnv> = async (c) => {
  const { range, gatewayId, integrationId } = c.req.valid("query");
  if (gatewayId) await getGateway(c.var.db, c.var.team.id, gatewayId);
  const rules = (await listPathGroups(c.var.db, c.var.team.id)).map(toRule);
  return c.json(
    await apiStats(c.env, { teamId: c.var.team.id, gatewayId, integrationId }, range, rules),
    200,
  );
};

export const listLogs: RouteHandler<typeof routes.listLogs, AppEnv> = async (c) => {
  const { range, gatewayId, integrationId, status, method, q, limit, section } =
    c.req.valid("query");
  if (gatewayId) await getGateway(c.var.db, c.var.team.id, gatewayId);
  if (section) {
    return c.json(
      await logSection(
        c.env,
        { teamId: c.var.team.id, gatewayId, integrationId },
        range,
        { status, method, q },
        section,
        limit,
      ),
      200,
    );
  }
  return c.json(
    await requestLogs(
      c.env,
      { teamId: c.var.team.id, gatewayId, integrationId },
      range,
      { status, method, q },
      limit,
    ),
    200,
  );
};
