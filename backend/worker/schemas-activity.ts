/** Request and response schemas for the team activity log. */
import { z } from "@hono/zod-openapi";

import { IntegrationId } from "./schema-fields";

const Time = z.number().int().openapi({ description: "Epoch milliseconds" });

export const ActivityQuery = z.object({
  integrationId: IntegrationId.optional(),
  before: z.coerce
    .number()
    .int()
    .positive()
    .optional()
    .openapi({ description: "Page back: events older than this createdAt" }),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const Actor = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
});

export const ActivityEventSchema = z
  .object({
    id: z.string(),
    action: z.string().openapi({ example: "token.refreshed" }),
    source: z
      .enum(["user", "cron", "gateway", "system"])
      .openapi({ description: "Who or what triggered it" }),
    actor: Actor.nullable(),
    integrationId: z.string().nullable(),
    integrationName: z.string().nullable(),
    targetId: z.string().nullable(),
    metadata: z.record(z.string(), z.unknown()).nullable(),
    createdAt: Time,
  })
  .openapi("ActivityEvent");

export const ActivityPageSchema = z
  .object({
    events: z.array(ActivityEventSchema),
    nextBefore: Time.nullable().openapi({
      description: "Pass as `before` for the next page; null = no more",
    }),
  })
  .openapi("ActivityPage");
