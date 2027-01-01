import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/identity";
import { getIdentitySettings } from "../../services/identity-rule";
import type { AppEnv } from "../../types";

/** Read identity settings for an endpoint without caching the response. */
export const identityGet: RouteHandler<typeof routes.identityGet, AppEnv> = async (c) => {
  c.header("Cache-Control", "no-store");
  return c.json(
    await getIdentitySettings(c.var.db, c.var.team.id, c.req.valid("param").integrationId),
    200,
  );
};
