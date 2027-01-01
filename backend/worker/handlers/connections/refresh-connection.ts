import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/connections";
import { tokenStub } from "../../gateway/token-stub";
import { conflict } from "../../lib/conflict";
import { isStaticProvider } from "../../providers/static-provider";
import { toConnectionDto } from "../../services/connections/connection-dto";
import { getConnection } from "../../services/connections/get-connection";
import { requireToken } from "../../services/connections/require-token";
import type { AppEnv } from "../../types";

/** Refresh an OAuth token and return the updated connection. */
export const refreshConnection: RouteHandler<typeof routes.refreshConnection, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const { connection } = await getConnection(db, team.id, connectionId);
  if (isStaticProvider(connection.provider)) {
    throw conflict("This connection has no token to refresh. Update its secret to rotate it.");
  }
  // The token manager records the refresh (or its failure) in the activity log.
  requireToken(
    await tokenStub(c.env, connectionId).forceRefresh(connectionId, {
      source: "user",
      userId: user.id,
    }),
  );
  const saved = await getConnection(db, team.id, connectionId);
  return c.json(toConnectionDto(saved, c.env.PUBLIC_URL), 200);
};
