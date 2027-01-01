import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/workspace";
import { getBrand } from "../../services/branding";
import type { AppEnv } from "../../types";
import { brandingView } from "./branding-view";

/** Read the team’s theme and editing permissions without caching. */
export const getBranding: RouteHandler<typeof routes.getBranding, AppEnv> = async (c) =>
  c.json(brandingView(c, await getBrand(c.var.db, c.var.team.id)), 200, {
    "Cache-Control": "private, no-store",
  });
