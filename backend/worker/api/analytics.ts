import { createRoute } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as analytics from "../schemas-analytics";
import { access } from "./access";
import { errors, session } from "./error-responses";
import { json } from "./json-response";

// ── Analytics (Workers Analytics Engine) ─────────────────────────────────────

export const teamAnalytics = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/analytics",
  tags: ["Analytics"],
  summary: "Team router traffic, with a series per integration",
  ...access("member"),
  request: { params: fields.TeamParams, query: analytics.TeamTrafficQuery },
  responses: {
    200: json(
      analytics.TeamAnalyticsSchema.partial({
        buckets: true,
        totals: true,
        integrations: true,
        gateways: true,
      }),
      "Selected series or complete analytics when section is omitted",
    ),
    ...errors(400, ...session, 404),
  },
});

export const networkMap = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/network",
  tags: ["Analytics"],
  summary:
    "Network map: clients (gateway keys) → gateway → endpoints, with traffic per node and per edge (at most 6 per side)",
  ...access("member"),
  request: { params: fields.TeamParams, query: analytics.AnalyticsQuery },
  responses: { 200: json(analytics.NetworkMapSchema, "Network map"), ...errors(...session, 404) },
});

export const listApis = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/apis",
  tags: ["Analytics"],
  summary: "Stats per API (method + path), optionally for one integration",
  ...access("member"),
  request: { params: fields.TeamParams, query: analytics.ScopedAnalyticsQuery },
  responses: { 200: json(analytics.ApiStatsSchema, "APIs"), ...errors(400, ...session, 404) },
});

export const listLogs = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/logs",
  tags: ["Analytics"],
  summary: "Router calls, newest first, with a volume histogram",
  ...access("member"),
  request: { params: fields.TeamParams, query: analytics.LogsQuery },
  responses: {
    200: json(
      analytics.RequestLogsSchema.partial({ entries: true, volume: true }),
      "Selected log data or both when section is omitted",
    ),
    ...errors(400, ...session, 404),
  },
});
