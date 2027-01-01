import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/connections";
import { toConnectionDto } from "../../services/connections/connection-dto";
import { getConnection } from "../../services/connections/get-connection";
import type { AppEnv } from "../../types";

/** Return one team connection without its secrets. */
export const getConnectionRecord: RouteHandler<typeof routes.getConnectionRecord, AppEnv> = async (
  c,
) => {
  const { connectionId } = c.req.valid("param");
  const saved = await getConnection(c.var.db, c.var.team.id, connectionId);
  return c.json(toConnectionDto(saved, c.env.PUBLIC_URL), 200);
};
