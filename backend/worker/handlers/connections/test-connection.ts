import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/connections";
import { tokenStub } from "../../gateway/token-stub";
import { callUpstream } from "../../gateway/upstream";
import { getCipher } from "../../lib/cipher";
import { conflict } from "../../lib/conflict";
import { parseJson } from "../../lib/parse-json";
import { recordAudit } from "../../services/audit";
import { getConnection } from "../../services/connections/get-connection";
import { providerContext } from "../../services/connections/provider-context";
import { requireProvider } from "../../services/connections/require-provider";
import { requireToken } from "../../services/connections/require-token";
import type { AppEnv } from "../../types";

const maxResponseCharacters = 4000;

/** Run a provider test call and record its status without logging the response body. */
export const testConnection: RouteHandler<typeof routes.testConnection, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const { connection } = await getConnection(db, team.id, connectionId);
  const provider = requireProvider(connection.provider); // refuses a saved credential: nothing to sign in or test
  const ctx = await providerContext(connection, await getCipher(c.env), c.env.PUBLIC_URL);
  const path = provider.testPath(ctx);
  if (!path) throw conflict("This connection has no test call. Set a test path first.");
  const token = requireToken(
    await tokenStub(c.env, connectionId).getAccessToken(connectionId, {
      source: "user",
      userId: user.id,
    }),
  );
  const res = await callUpstream({
    url: provider.upstreamUrl(ctx, path, ""),
    method: "GET",
    headers: new Headers({ Accept: "application/json" }),
    body: null,
    auth: { provider, ctx, accessToken: token.accessToken },
    timeoutMs: 30_000,
  });
  const text = await res.text();
  const json = parseJson(text);
  const body = json === undefined ? text.slice(0, maxResponseCharacters) : json;
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "connection.tested",
    targetId: connectionId,
    metadata: { name: connection.name, connectionId, ok: res.ok, status: res.status },
  });
  return c.json({ ok: res.ok, status: res.status, body }, 200);
};
