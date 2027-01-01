import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/account";
import * as apiTokens from "../../services/api-tokens";
import type { AppEnv } from "../../types";

/** List the current user’s token metadata without exposing secrets. */
export const listApiTokens: RouteHandler<typeof routes.listApiTokens, AppEnv> = async (c) => {
  const rows = await apiTokens.listApiTokens(c.var.db, c.var.user.id);
  return c.json(
    rows.map((row) => apiTokens.toTokenDto(row)),
    200,
  );
};
