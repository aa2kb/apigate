import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/connections";
import { getConnection } from "../../services/connections/get-connection";
import { connectionStatus } from "../../services/oauth-states/connection-status";
import type { AppEnv } from "../../types";

/** Look up sign-in status after checking team access to the connection. */
export const getSignInStatus: RouteHandler<typeof routes.getSignInStatus, AppEnv> = async (c) => {
  const { connectionId } = c.req.valid("param");
  await getConnection(c.var.db, c.var.team.id, connectionId);
  return c.json(await connectionStatus(c.var.db, connectionId), 200);
};
