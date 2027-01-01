import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/account";
import * as apiTokens from "../../services/api-tokens";
import type { AppEnv } from "../../types";

/** Revoke a token belonging to the current user. */
export const deleteApiToken: RouteHandler<typeof routes.deleteApiToken, AppEnv> = async (c) => {
  await apiTokens.deleteApiToken(c.var.db, c.var.user.id, c.req.valid("param").tokenId);
  return c.json({ ok: true as const }, 200);
};
