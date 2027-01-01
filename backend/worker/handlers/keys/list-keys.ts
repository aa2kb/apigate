import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/gateways";
import * as keys from "../../services/gateway-keys";
import type { AppEnv } from "../../types";

/** List gateway key metadata for a team. */
export const listKeys: RouteHandler<typeof routes.listKeys, AppEnv> = async (c) => {
  const rows = await keys.listGatewayKeys(c.var.db, c.var.team.id);
  return c.json(
    rows.map((row) => keys.toKeyDto(row)),
    200,
  );
};
