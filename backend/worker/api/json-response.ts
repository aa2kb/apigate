import type { z } from "@hono/zod-openapi";

/** Documents a JSON response using the route’s schema and status description. */
export const json = <T extends z.ZodType>(
  schema: T,
  description: string,
): { content: { "application/json": { schema: T } }; description: string } => ({
  content: { "application/json": { schema } },
  description,
});
