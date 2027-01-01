import type { RouteHandler } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { teamBranding } from "../../../db/schema";
import type * as routes from "../../api/workspace";
import { notFound } from "../../lib/not-found";
import { theme } from "../../services/branding";
import type { AppEnv } from "../../types";

/** Expose the public theme, hiding the logo when the public header is disabled. */
export const publicBranding: RouteHandler<typeof routes.publicBranding, AppEnv> = async (c) => {
  const row = await c.var.db.query.teamBranding.findFirst({
    where: eq(teamBranding.publicId, c.req.valid("param").brandId),
  });
  if (!row) throw notFound("Theme");
  c.header("Cache-Control", "no-store");
  const result = theme(row);
  return c.json({ ...result, logoUrl: result.publicHeader ? result.logoUrl : null }, 200);
};
