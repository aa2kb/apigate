import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/analytics";
import { getRequestLogs } from "../../services/analytics-logs";
import { getLogSection } from "../../services/analytics-logs/get-log-section";
import { getGateway } from "../../services/gateways";
import type { AppEnv } from "../../types";

/** Read filtered request logs or a selected log section. */
export const listLogs: RouteHandler<typeof routes.listLogs, AppEnv> = async (c) => {
  const {
    range,
    gatewayId,
    integrationId,
    status,
    method,
    q: search,
    limit,
    section,
  } = c.req.valid("query");
  if (gatewayId) await getGateway(c.var.db, c.var.team.id, gatewayId);
  if (section) {
    return c.json(
      await getLogSection(
        c.env,
        { teamId: c.var.team.id, gatewayId, integrationId },
        { range, filter: { status, method, q: search }, section, limit },
      ),
      200,
    );
  }
  return c.json(
    await getRequestLogs(
      c.env,
      { teamId: c.var.team.id, gatewayId, integrationId },
      { range, filter: { status, method, q: search }, limit },
    ),
    200,
  );
};
