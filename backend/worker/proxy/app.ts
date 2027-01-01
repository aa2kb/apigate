import { Hono } from "hono";
import type { Context } from "hono";

import { eventFor } from "../directory/events";
import { directoryKey, directoryName, unpack } from "../directory/snapshot";
import type { Snapshot } from "../directory/snapshot";
import { route } from "../gateway/forward";
import type { Source } from "../gateway/forward";
import { isAppHost } from "../gateway/host";
import { tokenStub } from "../gateway/token-stub";
import { apiError, HttpError } from "../lib/errors";
import { sha256Hex } from "../lib/hash";
import { hostOf } from "../lib/hostnames";
import { defaultGatewayId, isId } from "../lib/ids";
import { now } from "../lib/time";
import { logFailure } from "../log-failure";
import { collectIdentity } from "../services/identity";
import type { AppEnv } from "../types";
import { writeLog } from "../write-log";

const canonical = /^\/in_[0-9a-z]{16}\/api\/router(\/.*)?$/;
const legacy = /^\/(tm_[a-z0-9]{16})\/in_[a-z0-9]{16}\/api\/router(\/.*)?$/;

async function read(c: Context<AppEnv>, address: string) {
  if (!c.env.GATEWAY_KV || !c.env.GATEWAY_EVENTS) throw new Error("Missing gateway bindings");
  const key = await directoryKey(address);
  const raw = await c.env.GATEWAY_KV.get(key, { cacheTtl: 30 });
  // Only an absent record gets one internal lookup. A decoding error is
  // never treated as a cache miss. Both sources must authenticate the host.
  const sealed = raw === null ? await tokenStub(c.env, directoryName).resolveGateway(key) : raw;
  if (sealed === null) return null;
  const snapshot = await unpack(c.env, key, sealed);
  if (!isId("tm", snapshot.teamId) || !isId("gw", snapshot.gatewayId)) {
    throw new Error("Invalid address");
  }
  return snapshot;
}

function serve(c: Context<AppEnv>, snapshot: Snapshot) {
  return route(c, async (teamId, gatewayId, endpointId): Promise<Source> => {
    if (snapshot.teamId !== teamId || snapshot.gatewayId !== gatewayId) {
      throw new Error("Invalid gateway");
    }
    const endpoint = snapshot.endpoints.find(
      ({ target }) => target.id === endpointId && target.teamId === teamId,
    );
    return {
      attached: Boolean(endpoint),
      endpoint: async () => endpoint,
      async verify(raw) {
        if (!raw.startsWith("sgw_")) return null;
        const hash = await sha256Hex(raw);
        const grant = snapshot.grants.find((g) => g.keyHash === hash);
        if (
          !grant ||
          !isId("gk", grant.id) ||
          (grant.expiresAt !== null &&
            (!Number.isSafeInteger(grant.expiresAt) || grant.expiresAt <= now())) ||
          (grant.integrationId !== null && grant.integrationId !== endpointId)
        ) {
          return null;
        }
        return { id: grant.id };
      },
      async record(usage, req, buffer, { target, identity }) {
        const { requestId, path: _path, ...event } = usage;
        const observed =
          target.logRequests && identity
            ? await collectIdentity(c.env, identity, usage, req, buffer).catch(
                logFailure({
                  operation: "proxy.identity",
                  fallback: undefined,
                  traceId: requestId,
                }),
              )
            : undefined;
        const message = await eventFor(c.env, requestId, { ...event, identity: observed });
        const queue = c.env.GATEWAY_EVENTS!;
        // One more try. When that fails too, the caller logs the lost usage event.
        await queue.send(message).catch(async (error: unknown) => {
          writeLog({ level: "warn", operation: "proxy.usage.retry", error, traceId: requestId });
          return queue.send(message);
        });
      },
    };
  });
}

/** Resolve one coherent snapshot per gateway call, including route aliases. */
export function createProxyApp() {
  const app = new Hono<AppEnv>();
  const handler = async (c: Context<AppEnv>) => {
    const host = hostOf(c.req.url);
    const { path, method } = c.req;
    const missing = () => c.json(apiError("not_found", "Not found"), 404);
    if (isAppHost(host, c.env) || (c.env.UNKNOWN_HOSTS !== "reject" && host === "127.0.0.1")) {
      const teamId = legacy.exec(path)?.[1];
      if (!teamId) return missing();
      const row = await read(c, `legacy:${teamId}`);
      if (!row || row.teamId !== teamId || row.gatewayId !== defaultGatewayId(teamId)) {
        return missing();
      }
      return serve(c, row);
    }
    const row = await read(c, host);
    if (!row) return missing();
    c.set("hostGatewayId", row.gatewayId);
    c.set("hostTeamId", row.teamId);
    if (canonical.test(path)) return serve(c, row);
    const alias = row.endpoints
      .map((e) => e.target)
      .filter(
        (t) =>
          t.routePath &&
          (path === t.routePath || path.startsWith(`${t.routePath}/`)) &&
          (t.routeMethod === "ANY" ||
            t.routeMethod === method ||
            (method === "HEAD" && t.routeMethod === "GET")),
      )
      .sort((a, b) => b.routePath!.length - a.routePath!.length)[0];
    if (!alias?.routePath) return missing();
    c.set("alias", { integrationId: alias.id, prefix: alias.routePath });
    return serve(c, row);
  };
  app.all("/:integrationId/api/router", handler);
  app.all("/:integrationId/api/router/*", handler);
  app.all("/:teamId/:integrationId/api/router", handler);
  app.all("/:teamId/:integrationId/api/router/*", handler);
  app.all("*", handler);
  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json(apiError(err.code, err.message), err.status);
    return c.json(apiError("unavailable", "Gateway settings unavailable"), 503);
  });
  return app;
}
