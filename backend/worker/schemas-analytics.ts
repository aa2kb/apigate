/** Request and response schemas for router analytics (Workers Analytics Engine). */
import { z } from "@hono/zod-openapi";

import { METHODS, PATH_SEARCH, RANGE_KEYS, STATUS_CLASSES } from "./services/analytics-sql";

const IntegrationId = z.string().regex(/^in_[a-z0-9]{16}$/);
const Range = z.enum(RANGE_KEYS);
const Time = z.number().int().openapi({ description: "Epoch milliseconds" });
const Available = z
  .boolean()
  .openapi({ description: "False when analytics aren't configured (local dev)" });

export const AnalyticsQuery = z.object({ range: Range.default("24h") });
export const GatewayQuery = z.object({
  gatewayId: z
    .string()
    .regex(/^gw_[a-z0-9]{16}$/)
    .optional(),
});
export const GatewayAnalyticsQuery = AnalyticsQuery.extend(GatewayQuery.shape);
export const TeamTrafficQuery = GatewayAnalyticsQuery.extend({
  section: z.enum(["totals", "buckets", "gateways", "integrations"]).optional(),
});
export const ScopedAnalyticsQuery = GatewayAnalyticsQuery.extend({
  integrationId: IntegrationId.optional(),
});
export const LogsQuery = ScopedAnalyticsQuery.extend({
  section: z.enum(["entries", "volume"]).optional(),
  range: Range.default("1h"),
  status: z.enum(STATUS_CLASSES).optional(),
  method: z.enum(METHODS).optional(),
  q: z.string().regex(PATH_SEARCH, "Letters, digits and / _ - . ~ : @ { } only").optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

const Bucket = z.object({
  start: Time,
  requests: z.number(),
  errors: z.number(),
  avgMs: z.number(),
});
const Totals = z.object({
  requests: z.number(),
  errors: z.number(),
  avgMs: z.number(),
  successRate: z.number(),
});

export const IntegrationAnalyticsSchema = z
  .object({ range: Range, available: Available, buckets: z.array(Bucket), totals: Totals })
  .openapi("IntegrationAnalytics");

const requestSeries = z.array(z.number());
export const TeamAnalyticsSchema = IntegrationAnalyticsSchema.extend({
  gateways: z.array(
    z.object({ gatewayId: z.string(), requests: requestSeries, total: z.number() }),
  ),
  integrations: z.array(
    z.object({ integrationId: z.string(), requests: requestSeries, total: z.number() }),
  ),
}).openapi("TeamAnalytics");

export const ApiStatsSchema = z
  .object({
    range: Range,
    available: Available,
    truncated: z.boolean().openapi({
      description:
        "True when traffic had more distinct paths than could be grouped; the list shows the busiest",
    }),
    starts: z.array(Time),
    apis: z.array(
      z.object({
        method: z.string(),
        path: z.string().openapi({
          description:
            "Route after /api/router, without the query string, such as /task/{id}/dessert. Raw paths that no group covers appear as they are",
        }),
        source: z.enum(["Auto", "Direct"]).openapi({
          description:
            "Auto: grouped by the gateway (IDs, dates, learned values). Direct: a group you created, or a path seen as it is",
        }),
        groupId: z
          .string()
          .nullable()
          .openapi({ description: "The group that produced this route; null when none" }),
        groupName: z.string().nullable(),
        requests: z.number(),
        errors: z.number(),
        errorRate: z.number(),
        avgMs: z.number(),
        p95Ms: z.number(),
        lastSeenAt: Time,
        series: requestSeries,
      }),
    ),
  })
  .openapi("ApiStats");

export const RequestLogsSchema = z
  .object({
    range: Range,
    available: Available,
    volume: z.array(Bucket),
    entries: z.array(
      z.object({
        at: Time,
        integrationId: z.string(),
        method: z.string(),
        path: z.string(),
        status: z.number().int(),
        durationMs: z.number(),
        keyId: z.string().nullable(),
        requestId: z.string().nullable(),
        code: z.string().nullable(),
        calls: z.number().int().min(1).openapi({
          description:
            "Calls this entry stands for. Analytics Engine can keep one sampled row for several calls, so the volume can exceed the entries",
        }),
      }),
    ),
  })
  .openapi("RequestLogs");

const Traffic = { requests: z.number(), errors: z.number(), avgMs: z.number() };
const STATUSES = ["draft", "ready", "connected", "needs_reconnect", "disabled"] as const;

export const NetworkMapSchema = z
  .object({
    range: Range,
    available: Available,
    host: z.string().openapi({ example: "k3j9x2ab.apigate.dev" }),
    totals: Totals,
    clients: z.array(
      z.object({
        id: z
          .string()
          .nullable()
          .openapi({ description: "Gateway key id; null = calls without a valid key" }),
        name: z.string(),
        lastUsedAt: Time.nullable(),
        ...Traffic,
      }),
    ),
    endpoints: z.array(
      z.object({ id: z.string(), name: z.string(), status: z.enum(STATUSES), ...Traffic }),
    ),
    flows: z.array(
      z.object({
        keyId: z.string().nullable(),
        integrationId: z.string(),
        requests: z.number(),
        errors: z.number(),
      }),
    ),
  })
  .openapi("NetworkMap");
