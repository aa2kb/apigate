import type { Context } from "hono";

import type { Endpoint, Target } from "../directory/snapshot";
import { getCipher } from "../lib/cipher";
import { apiError, HttpError } from "../lib/errors";
import { defaultGatewayId, isId, randomId } from "../lib/ids";
import { now } from "../lib/time";
import { applyHeaderRules } from "../lib/transform";
import { logFailure } from "../log-failure";
import { joinUrl } from "../providers/oauth2-token";
import { getProvider } from "../providers/registry";
import { isStaticProvider, signStatic } from "../providers/static";
import { allowedHostOf, hostOfUrl, providerContext } from "../services/connections";
import { endpointStatus } from "../services/integrations";
import type { AppEnv } from "../types";
import { integrationOrigins } from "./cors";
import { observeBody } from "./observe-body";
import { requestDataPoint } from "./request-log";
import type { RequestLog, ResponseOutcome } from "./request-log";
import type { TokenResult } from "./token-manager";
import { tokenStub } from "./token-stub";
import { transformRequestBody, transformResponse } from "./transform-io";
import {
  callUpstream,
  forwardableRequestHeaders,
  isSafePath,
  passableResponseHeaders,
  UpstreamTimeout,
} from "./upstream";

/** Bodies up to this size are buffered so a request can be retried after a token refresh. */
export const RETRY_BODY_LIMIT = 1024 * 1024;

/** Gateway key from `Authorization: Bearer sgw_…` or `x-gateway-key`. */
export function gatewayKeyFrom(headers: Headers): string | null {
  const auth = headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  return bearer ?? headers.get("x-gateway-key");
}

/** Reads the request body: buffered when small enough to retry, otherwise streamed. */
async function readBody(
  req: Request,
): Promise<{ body: ArrayBuffer | ReadableStream | null; retryable: boolean }> {
  if (req.method === "GET" || req.method === "HEAD" || !req.body) {
    return { body: null, retryable: true };
  }
  const length = Number(req.headers.get("content-length") ?? NaN);
  if (Number.isFinite(length) && length <= RETRY_BODY_LIMIT) {
    return { body: await req.arrayBuffer(), retryable: true };
  }
  return { body: req.body, retryable: false };
}

type Outcome = {
  res: Response;
  keyId: string | null;
  code: string | null;
  endpoint: Target | null;
};

type Status = 400 | 401 | 404 | 405 | 409 | 429 | 502 | 504;
const fail = (
  c: Context<AppEnv>,
  keyId: string | null,
  endpoint: Target | null,
  status: Status,
  code: string,
  message: string,
  headers?: Record<string, string>,
): Outcome => ({
  res: c.json(apiError(code, message), status, headers),
  keyId,
  code,
  endpoint,
});

/** Team, endpoint and router prefix: from an alias path or the host on team domains, else from the path. */
export function routerTarget(c: Context<AppEnv>): {
  teamId: string;
  integrationId: string;
  prefix: string;
} {
  const alias = c.var.alias;
  if (alias && c.var.hostTeamId) {
    return { teamId: c.var.hostTeamId, integrationId: alias.integrationId, prefix: alias.prefix };
  }
  const integrationId = c.req.param("integrationId") ?? "";
  const hostTeamId = c.var.hostTeamId;
  if (hostTeamId) {
    return { teamId: hostTeamId, integrationId, prefix: `/${integrationId}/api/router` };
  }
  const teamId = c.req.param("teamId") ?? "";
  return { teamId, integrationId, prefix: `/${teamId}/${integrationId}/api/router` };
}

/**
 * ANY /{teamId}/{integrationId}/api/router/* on apigate.dev, /{integrationId}/api/router/* on a team domain
 * or custom domain, or an endpoint's own route path on a team domain — forwards to the upstream, then logs the call.
 */
export type Usage = {
  teamId: string;
  gatewayId: string;
  endpointId: string;
  requestId: string;
  keyId: string;
  connectionId: string | null;
  at: number;
  ms: number;
  path: string;
  status: number;
};
export type Source = {
  attached: boolean;
  verify(raw: string): Promise<{ id: string } | null>;
  endpoint(): Promise<Endpoint | undefined>;
  record(usage: Usage, req: Request, body: ArrayBuffer | null, endpoint: Endpoint): Promise<void>;
};

export async function route(
  c: Context<AppEnv>,
  sourceFor: (teamId: string, gatewayId: string, integrationId: string) => Promise<Source>,
): Promise<Response> {
  const started = now();
  const { teamId, integrationId, prefix } = routerTarget(c);
  if (!isId("tm", teamId) || !isId("in", integrationId)) {
    return c.json(apiError("not_found", "Endpoint not found"), 404);
  }
  const gatewayId = c.var.hostGatewayId ?? defaultGatewayId(teamId);
  const source = await sourceFor(teamId, gatewayId, integrationId);
  const attached = source.attached;
  const preflight = attached && (await answerPreflight(c, teamId, source));
  if (preflight) return preflight;

  const path = c.req.path.slice(prefix.length) || "/";
  // One request ID per call, made before any rule runs: the logs, x-gateway-request-id and both directions' rules share it.
  const requestId = randomId(12);
  const { res, keyId, code, endpoint } = await forward(
    c,
    teamId,
    integrationId,
    path,
    requestId,
    source,
    started,
  );
  const durationMs = now() - started;
  const log = (outcome: ResponseOutcome, bytes: number): RequestLog => ({
    gatewayId,
    teamId,
    integrationId,
    method: c.req.method,
    path,
    status: res.status,
    keyId,
    requestId,
    code,
    durationMs,
    outcome,
    bytes,
    totalMs: now() - started,
  });
  // An endpoint can turn request logging off (its settings): no data point is written.
  const write = (outcome: ResponseOutcome, bytes: number) =>
    endpoint?.logRequests === false
      ? undefined
      : c.env.GATEWAY_ANALYTICS?.writeDataPoint(requestDataPoint(log(outcome, bytes)));

  const out = new Headers(res.headers);
  out.set("x-gateway-request-id", requestId);
  const origin = c.req.header("origin");
  if (endpoint && origin && integrationOrigins(endpoint).includes(origin)) {
    out.set("access-control-allow-origin", origin);
    out.append("vary", "Origin");
    out.set("access-control-expose-headers", "x-gateway-request-id");
  }
  // The body goes to the caller as the provider sends it; the data point is written when it has ended (docs/streaming.md).
  if (!res.body) {
    write("completed", 0);
    return new Response(null, { status: res.status, statusText: res.statusText, headers: out });
  }
  return new Response(observeBody(res.body, write), {
    status: res.status,
    statusText: res.statusText,
    headers: out,
  });
}

/** A browser's CORS preflight carries no gateway key: it is answered for the browser origins the endpoint allows, and only for those. */
async function answerPreflight(
  c: Context<AppEnv>,
  teamId: string,
  source: Source,
): Promise<Response | null> {
  const origin = c.req.header("origin");
  const wanted = c.req.header("access-control-request-method");
  if (c.req.method !== "OPTIONS" || !origin || !wanted) return null;
  const endpoint = (await source.endpoint())?.target;
  if (!endpoint || endpoint.teamId !== teamId || !integrationOrigins(endpoint).includes(origin)) {
    return null;
  }
  const headers = new Headers({
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "access-control-max-age": "600",
    vary: "Origin, Access-Control-Request-Headers",
  });
  const requested = c.req.header("access-control-request-headers");
  if (requested) headers.set("access-control-allow-headers", requested);
  return new Response(null, { status: 204, headers });
}

async function forward(
  c: Context<AppEnv>,
  teamId: string,
  integrationId: string,
  path: string,
  requestId: string,
  source: Source,
  started: number,
): Promise<Outcome> {
  const rawKey = gatewayKeyFrom(c.req.raw.headers);
  if (!rawKey) {
    return fail(
      c,
      null,
      null,
      401,
      "unauthorized",
      "Send a gateway key: Authorization: Bearer sgw_…",
    );
  }
  const key = await source.verify(rawKey);
  if (!key) {
    return fail(
      c,
      null,
      null,
      401,
      "unauthorized",
      "Invalid or expired gateway key for this endpoint",
    );
  }

  if (!source.attached) return fail(c, key.id, null, 404, "not_found", "Endpoint not found");
  const endpoint = await source.endpoint();
  const integration = endpoint?.target;
  if (
    !endpoint ||
    !integration ||
    integration.teamId !== teamId ||
    integration.id !== integrationId
  ) {
    return fail(c, key.id, null, 404, "not_found", "Endpoint not found");
  }
  const error = (status: Status, code: string, message: string, headers?: Record<string, string>) =>
    fail(c, key.id, integration, status, code, message, headers);

  const { connection, access } = endpoint;
  if (connection && (connection.id !== integration.connectionId || connection.teamId !== teamId)) {
    return error(409, "not_connected", "Mismatched connection");
  }
  const status = endpointStatus(integration, connection);
  if (status !== "connected" || !integration.upstreamUrl) {
    return error(
      409,
      status === "needs_reconnect" ? "needs_reconnect" : "not_connected",
      "This endpoint isn't connected",
    );
  }
  if (
    integration.routeMethod !== "ANY" &&
    integration.routeMethod !== c.req.method &&
    !(c.req.method === "HEAD" && integration.routeMethod === "GET")
  ) {
    return error(
      405,
      "method_not_allowed",
      `This endpoint only accepts ${integration.routeMethod}`,
      { allow: integration.routeMethod },
    );
  }
  if (!isSafePath(path)) return error(400, "invalid_request", "Path may not contain '..'");

  // A connection can only be used for the destination it allows.
  const staticKind =
    connection && isStaticProvider(connection.provider) ? connection.provider : null;
  const provider = connection && !staticKind ? getProvider(connection.provider) : undefined;
  if (connection) {
    if (!provider && !staticKind) return error(409, "not_connected", "Unknown provider");
    if (allowedHostOf(connection.providerConfig) !== hostOfUrl(integration.upstreamUrl)) {
      return error(
        409,
        "destination_not_allowed",
        "This connection isn't allowed for this destination",
      );
    }
  }

  if (integration.rateLimitPerMinute > 0) {
    const slot = await tokenStub(c.env, `rl:${integrationId}`).takeRateSlot(
      integration.rateLimitPerMinute,
    );
    if (!slot.allowed) {
      return error(
        429,
        "rate_limited",
        `This endpoint is limited to ${integration.rateLimitPerMinute} requests per minute`,
        { "retry-after": String(slot.retryAfterSeconds) },
      );
    }
  }

  let url: string;
  try {
    url = joinUrl(integration.upstreamUrl, path, new URL(c.req.url).search);
  } catch (error_) {
    if (error_ instanceof HttpError) return error(400, "invalid_request", error_.message);
    throw error_;
  }

  const stub = connection && !staticKind ? tokenStub(c.env, connection.id) : null;
  let token: TokenResult | null = null;
  if (stub && connection) {
    token =
      access && access.accessExpiresAt > now() + 300_000
        ? {
            ok: true,
            accessToken: await (await getCipher(c.env)).decrypt(access.accessTokenEnc),
            expiresAt: access.accessExpiresAt,
            refreshed: false,
          }
        : await stub.getAccessToken(connection.id, {
            source: "gateway",
            gatewayKeyId: key.id,
            reason: "expiring",
          });
  }
  if (token && !token.ok) {
    return error(token.code === "refresh_failed" ? 502 : 409, token.code, token.message);
  }

  const ctx =
    connection && !staticKind
      ? await providerContext(connection, await getCipher(c.env), c.env.PUBLIC_URL)
      : null;
  const saved =
    connection && staticKind && connection.clientSecretEnc
      ? {
          username: connection.clientId,
          secret: await (await getCipher(c.env)).decrypt(connection.clientSecretEnc),
          headerName: connection.providerConfig?.headerName ?? null,
        }
      : null;
  if (staticKind && !saved) {
    return error(409, "not_connected", "This connection has no saved credential");
  }
  const read = await readBody(c.req.raw);
  const headers = forwardableRequestHeaders(c.req.raw.headers);
  // Request rules run before the credential is added, so rules can never replace or reveal it.
  const rules = integration.transform;
  // One instant per direction, so a header and a body rule using the current time agree.
  const requestAt = new Date();
  const ruleContext = { requestId, now: () => requestAt };
  applyHeaderRules(headers, rules.request.headers, ruleContext);
  const rewritten = await transformRequestBody(headers, read.body, rules.request.body, ruleContext);
  const body = rewritten.body;
  const retryable = rewritten.retryable ?? read.retryable;
  const timeoutMs = integration.timeoutSeconds * 1000;
  const send = (accessToken: string | null) => {
    const sent = new Headers(headers);
    if (staticKind && saved) signStatic(staticKind, sent, saved);
    return callUpstream({
      url,
      method: c.req.method,
      headers: sent,
      body,
      timeoutMs,
      ...(provider && ctx && accessToken && { auth: { provider, ctx, accessToken } }),
    });
  };

  let res: Response;
  try {
    res = await send(token?.ok ? token.accessToken : null);
    if (res.status === 401 && retryable && stub && connection) {
      token = await stub.forceRefresh(connection.id, {
        source: "gateway",
        gatewayKeyId: key.id,
        reason: "upstream_401",
      });
      if (token.ok) res = await send(token.accessToken);
    }
  } catch (error_) {
    if (error_ instanceof HttpError) return error(400, "invalid_request", error_.message);
    if (error_ instanceof UpstreamTimeout) {
      return error(
        504,
        "upstream_timeout",
        `The upstream didn't answer within ${integration.timeoutSeconds} seconds`,
      );
    }
    return error(502, "upstream_unreachable", "Couldn't reach the provider");
  }

  const answer = await transformResponse(
    res,
    passableResponseHeaders(res.headers),
    rules.response,
    { requestId, now: () => new Date() },
    c.req.method,
  );
  c.executionCtx.waitUntil(
    source
      .record(
        {
          teamId,
          endpointId: integrationId,
          gatewayId: c.var.hostGatewayId ?? defaultGatewayId(teamId),
          keyId: key.id,
          connectionId: connection?.id ?? null,
          at: started,
          ms: now() - started,
          path,
          status: answer.status,
          requestId,
        },
        c.req.raw,
        read.body instanceof ArrayBuffer ? read.body : null,
        endpoint,
      )
      .catch(logFailure({ operation: "gateway.usage", fallback: undefined, traceId: requestId })),
  );
  return { res: answer, keyId: key.id, code: null, endpoint: integration };
}
