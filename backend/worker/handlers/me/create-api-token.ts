import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/account";
import * as apiTokens from "../../services/api-tokens";
import type { AppEnv } from "../../types";

/** Issue a user token and return its secret once. */
export const createApiToken: RouteHandler<typeof routes.createApiToken, AppEnv> = async (c) => {
  const { name, expiresAt } = c.req.valid("json");
  const { token, record } = await apiTokens.createApiToken(c.var.db, {
    userId: c.var.user.id,
    name,
    expiresAt,
  });
  return c.json({ token, record: apiTokens.toTokenDto(record) }, 201);
};
