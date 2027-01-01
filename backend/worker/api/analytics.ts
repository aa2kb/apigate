import { createRoute } from "@hono/zod-openapi";

import * as s from "../schemas";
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
  request: { params: s.TeamParams, query: s.TeamTrafficQuery },
  responses: {
    200: json(
      s.TeamAnalyticsSchema.partial({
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
  request: { params: s.TeamParams, query: s.AnalyticsQuery },
  responses: { 200: json(s.NetworkMapSchema, "Network map"), ...errors(...session, 404) },
});

export const listApis = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/apis",
  tags: ["Analytics"],
  summary: "Stats per API (method + path), optionally for one integration",
  ...access("member"),
  request: { params: s.TeamParams, query: s.ScopedAnalyticsQuery },
  responses: { 200: json(s.ApiStatsSchema, "APIs"), ...errors(400, ...session, 404) },
});

export const listLogs = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/logs",
  tags: ["Analytics"],
  summary: "Router calls, newest first, with a volume histogram",
  ...access("member"),
  request: { params: s.TeamParams, query: s.LogsQuery },
  responses: {
    200: json(
      s.RequestLogsSchema.partial({ entries: true, volume: true }),
      "Selected log data or both when section is omitted",
    ),
    ...errors(400, ...session, 404),
  },
});
