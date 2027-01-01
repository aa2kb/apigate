import { z } from "@hono/zod-openapi";

const MAX_ORIGINS = 20;

const MAX_REQUESTS_PER_MINUTE = 100_000;

const MAX_TIMEOUT_SECONDS = 120;

const RouteMethod = z.enum(["ANY", "GET", "POST", "PUT", "PATCH", "DELETE"]);
export const RouteMethodField = RouteMethod.openapi({
  description: "Method the endpoint accepts; ANY accepts every method",
  example: "GET",
});
export const RoutePathField = z.string().max(200).nullable().openapi({
  description:
    "Path on the team's domain that serves like the router URL, e.g. /invoices. Null or / means none",
  example: "/invoices",
});
export const TimeoutField = z.number().int().min(1).max(MAX_TIMEOUT_SECONDS).openapi({
  description:
    "Seconds to wait for the upstream's response headers (1-120). The body can stream for longer",
  example: 30,
});
export const RateLimitField = z
  .number()
  .int()
  .min(0)
  .max(MAX_REQUESTS_PER_MINUTE)
  .openapi({ description: "Requests per minute for this endpoint; 0 means no limit", example: 0 });
export const OriginsField = z
  .array(z.string().max(200))
  .max(MAX_ORIGINS)
  .openapi({
    description:
      "Browser origins allowed to call the endpoint (CORS), e.g. https://app.example.com",
    example: ["https://app.example.com"],
  });
export const LogField = z.boolean().openapi({
  description: "Record request metadata (method, path, status, timing) in analytics and logs",
});
