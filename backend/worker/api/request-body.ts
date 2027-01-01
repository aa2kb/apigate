import type { z } from "@hono/zod-openapi";

/** Marks the JSON request body as required and preserves its inferred type. */
export const body = <T extends z.ZodType>(
  schema: T,
): { body: { content: { "application/json": { schema: T } }; required: boolean } } => ({
  body: { content: { "application/json": { schema } }, required: true },
});
