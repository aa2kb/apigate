import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/workspace";
import { sharing } from "../../services/sharing";
import type { AppEnv } from "../../types";

/** Return permitted viewers and creators for the selected team resources. */
export const resourceSharing: RouteHandler<typeof routes.resourceSharing, AppEnv> = async (c) => {
  c.header("Cache-Control", "private, no-store");
  return c.json(await sharing(c.var.db, c.var.team, c.req.valid("query")), 200);
};
