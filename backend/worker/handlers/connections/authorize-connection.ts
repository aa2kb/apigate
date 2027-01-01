import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/connections";
import { badRequest } from "../../lib/bad-request";
import { getCipher } from "../../lib/cipher";
import { conflict } from "../../lib/conflict";
import { isStaticProvider } from "../../providers/static-provider";
import { getConnection } from "../../services/connections/get-connection";
import { isComplete } from "../../services/connections/is-complete";
import { providerContext } from "../../services/connections/provider-context";
import { requireProvider } from "../../services/connections/require-provider";
import { createState } from "../../services/oauth-states";
import type { AppEnv } from "../../types";

/** Create a short-lived sign-in state and return the provider redirect. */
export const authorizeConnection: RouteHandler<typeof routes.authorizeConnection, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const { connection } = await getConnection(db, team.id, connectionId);
  if (isStaticProvider(connection.provider)) {
    throw conflict("This connection has no sign-in. Update its secret to rotate it.");
  }
  if (connection.status === "draft" || !isComplete(connection)) {
    throw badRequest("Add the client ID, client secret and URLs before connecting");
  }
  const provider = requireProvider(connection.provider);
  const ctx = await providerContext(connection, await getCipher(c.env), c.env.PUBLIC_URL);
  const { state, expiresAt } = await createState(db, connectionId, user.id);
  return c.json({ authorizeUrl: provider.authorizeUrl(ctx, state), expiresAt }, 200);
};
