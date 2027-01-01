import { z } from "@hono/zod-openapi";

import { GatewayQuery } from "./schemas-analytics";

const DEFAULT_PAGE_SIZE = 25;

const MAX_GROUP_LENGTH = 120;

const endpoint = z.string().regex(/^in_[a-z0-9]{16}$/);
export const scope = GatewayQuery.extend({ integrationId: endpoint.optional() });
export const settings = z.object({ enabled: z.boolean() });
export const create = z.object({
  integrationId: endpoint,
  name: z.string().trim().min(1).max(48),
  prefix: z
    .string()
    .trim()
    .max(MAX_GROUP_LENGTH)
    .regex(/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]+\/?$/),
  includeExisting: z.boolean().optional(),
});
export const assign = z.object({
  integrationId: endpoint,
  groupId: z.string().min(1).max(MAX_GROUP_LENGTH),
  routeIds: z
    .array(z.string().regex(/^[0-9a-f]{64}$/))
    .min(1)
    .max(100),
});

const metrics = z.object({
  requests: z.number(),
  successRate: z.number().nullable(),
  errorRate: z.number().nullable(),
  avgMs: z.number().nullable(),
});
const group = metrics.extend({
  apis: z.array(
    metrics.extend({
      id: z.string(),
      method: z.string(),
      path: z.string(),
      source: z.enum(["Pattern", "Manual", "AI", "Ungrouped"]),
    }),
  ),
});
const namedGroup = group.extend({ id: z.string(), name: z.string(), prefix: z.string() });
export const report = settings.extend({
  review: z.object({
    at: z.number().nullable(),
    status: z.string(),
    reviewed: z.number(),
    assigned: z.number(),
  }),
  available: z.boolean(),
  truncated: z.boolean(),
  endpoints: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      ungrouped: group,
      groups: z.array(namedGroup),
    }),
  ),
});
export const grouping = report.pick({ enabled: true, review: true }).openapi("DiscoverySettings");
export const page = scope.extend({
  cursor: endpoint.optional().openapi({ description: "Last endpoint ID from the previous page" }),
  limit: z.coerce.number().int().min(1).max(100).default(DEFAULT_PAGE_SIZE),
});
export const groups = report
  .pick({ available: true, truncated: true, endpoints: true })
  .extend({ nextCursor: endpoint.nullable() })
  .openapi("DiscoveryGroups");
export type Report = z.infer<typeof report>;
