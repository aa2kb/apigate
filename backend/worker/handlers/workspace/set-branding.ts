import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/workspace";
import { saveBrand, validateColors } from "../../services/branding";
import type { AppEnv } from "../../types";
import { auditBranding } from "./audit-branding";
import { brandingView } from "./branding-view";

/** Validate team colors, persist them and audit the update. */
export const setBranding: RouteHandler<typeof routes.setBranding, AppEnv> = async (c) => {
  const row = await saveBrand(c.var.db, c.var.team.id, validateColors(c.req.valid("json")));
  await auditBranding(c, "branding.updated");
  return c.json(brandingView(c, row), 200);
};
