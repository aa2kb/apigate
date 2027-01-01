import { z } from "@hono/zod-openapi";

import { ConnectionId, MAX_NAME_LENGTH } from "./schema-fields";
import {
  RouteMethodField,
  RoutePathField,
  TimeoutField,
  RateLimitField,
  OriginsField,
  LogField,
} from "./schemas-routing";
import { TransformSchema } from "./schemas-rules";

const MAX_UPSTREAM_LENGTH = 2000;

export const CreateIntegrationBody = z
  .object({
    upstreamUrl: z.string().trim().min(1).max(MAX_UPSTREAM_LENGTH).openapi({
      description:
        "Where the endpoint forwards to: an https:// URL. The request path after /api/router is appended to it",
      example: "https://api.acme.com/v1",
    }),
    name: z
      .string()
      .trim()
      .min(1)
      .max(MAX_NAME_LENGTH)
      .optional()
      .openapi({ description: "Defaults to the last path segment of the URL, else its host" }),
    connectionId: ConnectionId.nullable().optional().openapi({
      description:
        "A connected connection (OAuth, API key, Bearer or Basic) allowed for this destination (same host). Null or left out: a public upstream without authentication",
    }),
    routeMethod: RouteMethodField.optional(),
    routePath: RoutePathField.optional(),
    timeoutSeconds: TimeoutField.optional(),
    rateLimitPerMinute: RateLimitField.optional(),
    allowedOrigins: OriginsField.optional(),
    logRequests: LogField.optional(),
    transform: TransformSchema.optional().openapi({
      description: "Request and response rules for the new endpoint",
    }),
  })
  .openapi("CreateIntegration");

export const UpdateIntegrationBody = z
  .object({
    name: z.string().trim().min(1).max(MAX_NAME_LENGTH).optional(),
    upstreamUrl: z.string().trim().min(1).max(MAX_UPSTREAM_LENGTH).optional(),
    connectionId: ConnectionId.nullable()
      .optional()
      .openapi({ description: "Null removes the authentication (a public upstream)" }),
    routeMethod: RouteMethodField.optional(),
    routePath: RoutePathField.optional(),
    timeoutSeconds: TimeoutField.optional(),
    rateLimitPerMinute: RateLimitField.optional(),
    allowedOrigins: OriginsField.optional(),
    logRequests: LogField.optional(),
    transform: TransformSchema.optional().openapi({
      description: "Replaces all rules of the endpoint; leave it out to keep them",
    }),
  })
  .openapi("UpdateIntegration");
