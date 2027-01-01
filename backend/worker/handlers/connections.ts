import type { RouteHandler } from "@hono/zod-openapi";

import { tokenStub } from "../gateway/integration-token";
import { callUpstream } from "../gateway/upstream";
import { getCipher } from "../lib/cipher";
import { badRequest, conflict, HttpError } from "../lib/errors";
import { parseJson } from "../lib/parse-json";
import { isStaticProvider } from "../providers/static";
import type * as routes from "../routes";
import { recordAudit } from "../services/audit";
import * as svc from "../services/connections";
import { connectionStatus, createState } from "../services/oauth-states";
import { deleteTokens } from "../services/tokens";
import type { AppEnv } from "../types";

type Loaded = Awaited<ReturnType<typeof svc.getConnection>>;
const dto = (r: Loaded, publicUrl: string) =>
  svc.toConnectionDto(r.connection, r.token, r.endpoints, publicUrl);

export const listConnections: RouteHandler<typeof routes.listConnections, AppEnv> = async (c) => {
  const rows = await svc.listConnections(c.var.db, c.var.team.id);
  return c.json(
    rows.map((r) => svc.toConnectionDto(r.connection, r.token, r.endpoints, c.env.PUBLIC_URL)),
    200,
  );
};

export const createConnection: RouteHandler<typeof routes.createConnection, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const input = c.req.valid("json");
  const connection = await svc.createConnection(
    db,
    { ...input, teamId: team.id, createdBy: user.id },
    await getCipher(c.env),
  );
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "connection.created",
    targetId: connection.id,
    metadata: { name: connection.name, connectionId: connection.id },
  });
  return c.json(dto(await svc.getConnection(db, team.id, connection.id), c.env.PUBLIC_URL), 201);
};

export const getConnectionRecord: RouteHandler<typeof routes.getConnectionRecord, AppEnv> = async (
  c,
) => {
  const { connectionId } = c.req.valid("param");
  return c.json(
    dto(await svc.getConnection(c.var.db, c.var.team.id, connectionId), c.env.PUBLIC_URL),
    200,
  );
};

export const updateConnection: RouteHandler<typeof routes.updateConnection, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const patch = c.req.valid("json");
  const current = await svc.getConnection(db, team.id, connectionId);
  const { disconnected } = await svc.updateConnection(
    db,
    current.connection,
    patch,
    await getCipher(c.env),
  );
  if (disconnected) await tokenStub(c.env, connectionId).reset();
  const changed = Object.keys(patch).map((k) =>
    k === "clientSecret" ? "clientSecret (hidden)" : k,
  );
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "connection.updated",
    targetId: connectionId,
    metadata: { name: current.connection.name, connectionId, changed, disconnected },
  });
  return c.json(
    {
      connection: dto(await svc.getConnection(db, team.id, connectionId), c.env.PUBLIC_URL),
      disconnected,
    },
    200,
  );
};

export const deleteConnection: RouteHandler<typeof routes.deleteConnection, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const { connection } = await svc.getConnection(db, team.id, connectionId);
  await svc.deleteConnection(db, connectionId);
  await tokenStub(c.env, connectionId).reset();
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "connection.deleted",
    targetId: connectionId,
    metadata: { name: connection.name, connectionId },
  });
  return c.json({ ok: true as const }, 200);
};

export const authorizeConnection: RouteHandler<typeof routes.authorizeConnection, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const { connection } = await svc.getConnection(db, team.id, connectionId);
  if (isStaticProvider(connection.provider)) {
    throw conflict("This connection has no sign-in. Update its secret to rotate it.");
  }
  if (connection.status === "draft" || !svc.isComplete(connection)) {
    throw badRequest("Add the client ID, client secret and URLs before connecting");
  }
  const provider = svc.requireProvider(connection.provider);
  const ctx = await svc.providerContext(connection, await getCipher(c.env), c.env.PUBLIC_URL);
  const { state, expiresAt } = await createState(db, connectionId, user.id);
  return c.json({ authorizeUrl: provider.authorizeUrl(ctx, state), expiresAt }, 200);
};

export const getSignInStatus: RouteHandler<typeof routes.getSignInStatus, AppEnv> = async (c) => {
  const { connectionId } = c.req.valid("param");
  await svc.getConnection(c.var.db, c.var.team.id, connectionId);
  return c.json(await connectionStatus(c.var.db, connectionId), 200);
};

/** Throws 409/502 when the connection has no usable token. */
function requireToken(result: Awaited<ReturnType<ReturnType<typeof tokenStub>["getAccessToken"]>>) {
  if (result.ok) return result;
  throw new HttpError(result.code === "refresh_failed" ? 502 : 409, result.code, result.message);
}

export const testConnection: RouteHandler<typeof routes.testConnection, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const { connection } = await svc.getConnection(db, team.id, connectionId);
  const provider = svc.requireProvider(connection.provider); // refuses a saved credential: nothing to sign in or test
  const ctx = await svc.providerContext(connection, await getCipher(c.env), c.env.PUBLIC_URL);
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
  const body = json === undefined ? text.slice(0, 4000) : json;
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "connection.tested",
    targetId: connectionId,
    metadata: { name: connection.name, connectionId, ok: res.ok, status: res.status },
  });
  return c.json({ ok: res.ok, status: res.status, body }, 200);
};

export const refreshConnection: RouteHandler<typeof routes.refreshConnection, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const { connection } = await svc.getConnection(db, team.id, connectionId);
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
  return c.json(dto(await svc.getConnection(db, team.id, connectionId), c.env.PUBLIC_URL), 200);
};

export const disconnectConnection: RouteHandler<
  typeof routes.disconnectConnection,
  AppEnv
> = async (c) => {
  const { db, user, team } = c.var;
  const { connectionId } = c.req.valid("param");
  const { connection } = await svc.getConnection(db, team.id, connectionId);
  if (isStaticProvider(connection.provider)) {
    throw conflict(
      "This connection has no sign-in to disconnect. Delete it, or update its secret to rotate it.",
    );
  }
  await deleteTokens(db, connectionId);
  await svc.setConnectionStatus(db, connectionId, svc.isComplete(connection) ? "ready" : "draft");
  await tokenStub(c.env, connectionId).reset();
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "connection.disconnected",
    targetId: connectionId,
    metadata: { name: connection.name, connectionId },
  });
  return c.json(dto(await svc.getConnection(db, team.id, connectionId), c.env.PUBLIC_URL), 200);
};
