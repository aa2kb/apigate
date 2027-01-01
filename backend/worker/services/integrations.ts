import { and, desc, eq, isNotNull } from "drizzle-orm";

import type { Db } from "../../db/client";
import { gatewayEndpoints, connections, integrations } from "../../db/schema";
import type { Connection, Integration } from "../../db/schema";
import { badRequest, conflict, notFound } from "../lib/errors";
import { defaultGatewayId, newId } from "../lib/ids";
/** Endpoints: a gateway URL (in_…) that forwards to an upstream URL, with or without a connection. The table is still called integrations. */
import { requirePresent } from "../lib/require-present";
import { now } from "../lib/time";
import { normalizeTransform, parseStoredTransform, validateTransform } from "../lib/transform";
import type { Transform } from "../lib/transform";
import { hostRouterUrl, routerUrl } from "../lib/urls";
import { credentialHeader } from "../providers/static";
import { allowedHostOf, connectionsByIds, hostOfUrl } from "./connections";

export const ROUTE_METHODS = ["ANY", "GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type RouteMethod = (typeof ROUTE_METHODS)[number];
export type EndpointStatus = "draft" | "ready" | "connected" | "needs_reconnect";

export const TIMEOUT_MAX_SECONDS = 120;
export const RATE_LIMIT_MAX = 100_000;
export const ORIGINS_MAX = 20;

export type EndpointSettings = {
  routeMethod?: RouteMethod | undefined;
  /** Path on the team's domain, e.g. "/invoices"; null or "/" = none. */
  routePath?: string | null | undefined;
  timeoutSeconds?: number | undefined;
  rateLimitPerMinute?: number | undefined;
  allowedOrigins?: string[] | undefined;
  logRequests?: boolean | undefined;
  /** Header and JSON rules for both directions; replaces all rules when given. */
  transform?: Transform | undefined;
};

export type EndpointInput = EndpointSettings & {
  name?: string | undefined;
  upstreamUrl: string;
  connectionId?: string | null | undefined;
};
export type EndpointPatch = EndpointSettings & {
  name?: string | undefined;
  upstreamUrl?: string | undefined;
  connectionId?: string | null | undefined;
};

/** Public shape of an endpoint (never includes secrets or tokens). */
export type IntegrationDto = {
  id: string;
  teamId: string;
  name: string;
  status: EndpointStatus;
  /** "none" = a public upstream (callers still need a gateway key); otherwise the kind of the connection that signs requests to the origin. */
  authentication: "none" | "oauth" | "api_key" | "bearer" | "basic";
  upstreamUrl: string | null;
  connectionId: string | null;
  connection: {
    id: string;
    name: string;
    provider: string;
    status: Connection["status"];
    allowedHost: string | null;
  } | null;
  routeMethod: RouteMethod;
  routePath: string | null;
  timeoutSeconds: number;
  rateLimitPerMinute: number;
  allowedOrigins: string[];
  logRequests: boolean;
  transform: Transform;
  routerUrl: string;
  /** Gateway URL of the route on the team's domain; null without a route path. */
  routeUrl: string | null;
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number | null;
};

/** The state of an endpoint follows its connection; a public upstream is always usable, no URL means a draft. */
export function endpointStatus(
  i: Pick<Integration, "upstreamUrl" | "connectionId">,
  connection: Pick<Connection, "status"> | null | undefined,
): EndpointStatus {
  if (!i.upstreamUrl) return "draft";
  if (!i.connectionId) return "connected";
  if (!connection) return "draft";
  return connection.status === "draft" ? "draft" : connection.status;
}

export function toIntegrationDto(
  i: Integration,
  connection: Connection | null | undefined,
  publicUrl: string,
  gatewayOrigin?: string,
): IntegrationDto {
  return {
    id: i.id,
    teamId: i.teamId,
    name: i.name,
    status: endpointStatus(i, connection),
    authentication: i.connectionId
      ? connection && connection.provider !== "oauth2"
        ? (connection.provider as IntegrationDto["authentication"])
        : "oauth"
      : "none",
    upstreamUrl: i.upstreamUrl,
    connectionId: i.connectionId,
    connection: connection
      ? {
          id: connection.id,
          name: connection.name,
          provider: connection.provider,
          status: connection.status,
          allowedHost: allowedHostOf(connection.providerConfig),
        }
      : null,
    routeMethod: i.routeMethod as RouteMethod,
    routePath: i.routePath,
    timeoutSeconds: i.timeoutSeconds,
    rateLimitPerMinute: i.rateLimitPerMinute,
    allowedOrigins: i.allowedOrigins,
    logRequests: i.logRequests,
    transform: parseStoredTransform(JSON.stringify(i.transform)),
    routerUrl: gatewayOrigin
      ? hostRouterUrl(gatewayOrigin, i.id)
      : routerUrl(publicUrl, i.teamId, i.id),
    routeUrl:
      gatewayOrigin && i.routePath ? `${gatewayOrigin.replace(/\/+$/, "")}${i.routePath}` : null,
    createdAt: i.createdAt,
    updatedAt: i.updatedAt,
    lastUsedAt: i.lastUsedAt,
  };
}

/** An https URL without credentials or fragment, on a public host name. Returns it as the URL parser writes it, without a trailing slash. */
export function normalizeUpstreamUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw badRequest("Enter the destination as a full https:// URL.");
  }
  if (url.protocol !== "https:") throw badRequest("The destination must be an https:// URL.");
  if (url.username || url.password) {
    throw badRequest("The destination can't contain a user name or password.");
  }
  if (url.hash) throw badRequest("The destination can't contain a # fragment.");
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^[\d.]+$/.test(host) ||
    host.startsWith("[")
  ) {
    throw badRequest("Use a public host name, not an IP address or a local name.");
  }
  return url.href.replace(/\/+$/, "") || url.origin;
}

/** Name from the URL: the last path segment, else the host. */
export function inferName(upstreamUrl: string): string {
  const url = new URL(upstreamUrl);
  const last = url.pathname.split("/").filter(Boolean).pop();
  return decodeURIComponent(last ?? url.hostname).slice(0, 80);
}

const ROUTE_PATH = /^\/[A-Za-z0-9/_~.%+-]*$/;

export function normalizeRoutePath(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim().replace(/\/+$/, "");
  if (trimmed === "") return null;
  if (
    !ROUTE_PATH.test(trimmed) ||
    trimmed.split("/").some((s) => s === "..") ||
    /^\/in_[0-9a-z]{16}(\/|$)/.test(trimmed)
  ) {
    throw badRequest("Enter a gateway path beginning with /, without a query or fragment.");
  }
  return trimmed;
}

export function normalizeOrigins(list: string[]): string[] {
  const out = new Set<string>();
  for (const raw of list) {
    const text = raw.trim();
    if (!text) continue;
    let origin: string;
    try {
      const url = new URL(text);
      if (
        !/^https?:$/.test(url.protocol) ||
        url.username ||
        url.password ||
        url.pathname !== "/" ||
        url.search ||
        url.hash
      ) {
        throw new Error("shape");
      }
      origin = url.origin;
    } catch {
      throw badRequest(
        `"${text}" isn't a browser origin. Use the form https://app.example.com, without a path.`,
      );
    }
    out.add(origin);
  }
  if (out.size > ORIGINS_MAX) throw badRequest(`Allow at most ${ORIGINS_MAX} browser origins.`);
  return [...out];
}

/** Validates and cleans the rules. Rules may not touch the header the origin credential is sent in. */
export function checkTransform(
  transform: Transform,
  connection: Pick<Connection, "provider" | "providerConfig"> | null | undefined,
): Transform {
  const clean = normalizeTransform(transform);
  const protectedExtra = connection
    ? [credentialHeader(connection)].filter((h): h is string => Boolean(h))
    : [];
  const issues = validateTransform(clean, protectedExtra);
  if (issues.length > 0) throw badRequest(`${issues.map((i) => i.message).join(". ")}.`);
  return clean;
}

/** How many rules each list holds, for the activity log (never the values). */
export function ruleCounts(t: Transform) {
  return {
    requestHeaders: t.request.headers.length,
    requestBody: t.request.body.length,
    responseHeaders: t.response.headers.length,
    responseBody: t.response.body.length,
  };
}

function checkSettings(s: EndpointSettings): void {
  if (s.routeMethod !== undefined && !ROUTE_METHODS.includes(s.routeMethod)) {
    throw badRequest("Method must be ANY, GET, POST, PUT, PATCH or DELETE.");
  }
  if (
    s.timeoutSeconds !== undefined &&
    (!Number.isInteger(s.timeoutSeconds) ||
      s.timeoutSeconds < 1 ||
      s.timeoutSeconds > TIMEOUT_MAX_SECONDS)
  ) {
    throw badRequest(`Timeout must be a whole number of seconds from 1 to ${TIMEOUT_MAX_SECONDS}.`);
  }
  if (
    s.rateLimitPerMinute !== undefined &&
    (!Number.isInteger(s.rateLimitPerMinute) ||
      s.rateLimitPerMinute < 0 ||
      s.rateLimitPerMinute > RATE_LIMIT_MAX)
  ) {
    throw badRequest(
      `Requests per minute must be a whole number from 0 (no limit) to ${RATE_LIMIT_MAX}.`,
    );
  }
}

/** The connection must be this team's, and allowed for the destination: same host. Only checks connected state when asked (a new attachment). */
async function checkConnection(
  db: Db,
  teamId: string,
  connectionId: string,
  upstreamUrl: string,
  requireConnected: boolean,
): Promise<Connection> {
  const [connection] = await db
    .select()
    .from(connections)
    .where(and(eq(connections.id, connectionId), eq(connections.teamId, teamId)));
  if (!connection) throw badRequest("That connection isn't in this team.");
  const allowed = allowedHostOf(connection.providerConfig);
  if (!allowed || allowed !== hostOfUrl(upstreamUrl)) {
    throw badRequest(
      "Choose a destination on this connection's allowed host, or select a different connection.",
    );
  }
  if (requireConnected && connection.status !== "connected") {
    throw badRequest(
      "Choose a connected connection allowed for this destination. Authorize an OAuth connection first.",
    );
  }
  return connection;
}

// Postgres checks route conflicts on both assignment and endpoint edits (migration 0001).

export async function createIntegration(
  db: Db,
  input: EndpointInput & { teamId: string; createdBy: string },
): Promise<Integration> {
  checkSettings(input);
  const upstreamUrl = normalizeUpstreamUrl(input.upstreamUrl);
  const routePath = normalizeRoutePath(input.routePath);
  const routeMethod = input.routeMethod ?? "ANY";
  const connectionId = input.connectionId ?? null;
  const connection = connectionId
    ? await checkConnection(db, input.teamId, connectionId, upstreamUrl, true)
    : null;
  const transform = input.transform ? checkTransform(input.transform, connection) : undefined;

  const name = (input.name?.trim() || inferName(upstreamUrl)).slice(0, 80);
  const t = now();
  try {
    const [row] = await db
      .insert(integrations)
      .values({
        id: newId("in"),
        teamId: input.teamId,
        provider: "oauth2",
        name,
        status: "ready",
        createdBy: input.createdBy,
        createdAt: t,
        updatedAt: t,
        upstreamUrl,
        connectionId,
        routeMethod,
        routePath,
        ...(input.timeoutSeconds !== undefined && { timeoutSeconds: input.timeoutSeconds }),
        ...(input.rateLimitPerMinute !== undefined && {
          rateLimitPerMinute: input.rateLimitPerMinute,
        }),
        ...(input.allowedOrigins !== undefined && {
          allowedOrigins: normalizeOrigins(input.allowedOrigins),
        }),
        ...(input.logRequests !== undefined && { logRequests: input.logRequests }),
        ...(transform && { transform }),
      })
      .returning();
    return requirePresent(row, "new endpoint");
  } catch (error) {
    if (/Gateway route conflict|duplicate key/i.test(String((error as Error)?.cause ?? error))) {
      throw conflict("This method and gateway path are already in use.");
    }
    throw error;
  }
}

/** Endpoints of a team with their connections. */
export async function listIntegrations(db: Db, teamId: string) {
  const rows = await db
    .select()
    .from(integrations)
    .where(eq(integrations.teamId, teamId))
    .orderBy(desc(integrations.createdAt));
  const byId = await connectionsByIds(
    db,
    rows.flatMap((r) => (r.connectionId ? [r.connectionId] : [])),
  );
  return rows.map((integration) => ({
    integration,
    connection: integration.connectionId ? (byId.get(integration.connectionId) ?? null) : null,
  }));
}

/** Loads an endpoint of a team with its connection, or throws 404. */
export async function getIntegration(db: Db, teamId: string, integrationId: string) {
  const [integration] = await db
    .select()
    .from(integrations)
    .where(and(eq(integrations.id, integrationId), eq(integrations.teamId, teamId)));
  if (!integration) throw notFound("Endpoint");
  const connection = integration.connectionId
    ? ((await connectionsByIds(db, [integration.connectionId])).get(integration.connectionId) ??
      null)
    : null;
  return { integration, connection };
}

/**
 * Applies a patch to one endpoint. Only this endpoint changes: other endpoints on the same connection keep their settings.
 * A connection is checked again when it is newly attached or the destination moves.
 */
export async function updateIntegration(
  db: Db,
  current: Integration,
  patch: EndpointPatch,
): Promise<Integration> {
  checkSettings(patch);
  if (patch.name !== undefined && !patch.name.trim()) throw badRequest("Name can't be empty");
  const upstreamUrl =
    patch.upstreamUrl === undefined ? current.upstreamUrl : normalizeUpstreamUrl(patch.upstreamUrl);
  const connectionId = patch.connectionId === undefined ? current.connectionId : patch.connectionId;
  let connection: Connection | null = null;
  if (connectionId) {
    if (!upstreamUrl) throw badRequest("Set the destination URL before choosing a connection.");
    const changed = connectionId !== current.connectionId || upstreamUrl !== current.upstreamUrl;
    if (changed) {
      connection = await checkConnection(
        db,
        current.teamId,
        connectionId,
        upstreamUrl,
        connectionId !== current.connectionId,
      );
    } else if (patch.transform) {
      connection = (await connectionsByIds(db, [connectionId])).get(connectionId) ?? null;
    }
  }
  const transform = patch.transform
    ? checkTransform(patch.transform, connection)
    : current.transform;
  const routePath =
    patch.routePath === undefined ? current.routePath : normalizeRoutePath(patch.routePath);
  const routeMethod = patch.routeMethod ?? (current.routeMethod as RouteMethod);

  try {
    const [row] = await db
      .update(integrations)
      .set({
        name: patch.name?.trim() ?? current.name,
        upstreamUrl,
        connectionId,
        routeMethod,
        routePath,
        timeoutSeconds: patch.timeoutSeconds ?? current.timeoutSeconds,
        rateLimitPerMinute: patch.rateLimitPerMinute ?? current.rateLimitPerMinute,
        allowedOrigins:
          patch.allowedOrigins === undefined
            ? current.allowedOrigins
            : normalizeOrigins(patch.allowedOrigins),
        logRequests: patch.logRequests ?? current.logRequests,
        transform,
        updatedAt: now(),
      })
      .where(eq(integrations.id, current.id))
      .returning();
    if (!row) throw notFound("Endpoint");
    return row;
  } catch (error) {
    if (/Gateway route conflict|duplicate key/i.test(String((error as Error)?.cause ?? error))) {
      throw conflict("This method and gateway path are already in use.");
    }
    throw error;
  }
}

export async function deleteIntegration(db: Db, integrationId: string): Promise<void> {
  await db.delete(integrations).where(eq(integrations.id, integrationId));
}

/** The endpoint whose route path starts the request path (the longest wins) and accepts the method, with the path prefix to strip. */
export async function findRouteAlias(
  db: Db,
  teamId: string,
  method: string,
  path: string,
  gatewayId = defaultGatewayId(teamId),
): Promise<{ integrationId: string; prefix: string } | null> {
  const rows = await db
    .select({
      id: integrations.id,
      routePath: integrations.routePath,
      routeMethod: integrations.routeMethod,
    })
    .from(integrations)
    .innerJoin(gatewayEndpoints, eq(gatewayEndpoints.endpointId, integrations.id))
    .where(
      and(
        eq(gatewayEndpoints.gatewayId, gatewayId),
        eq(integrations.teamId, teamId),
        isNotNull(integrations.routePath),
      ),
    );
  const hits = rows
    .filter(
      (r) =>
        r.routePath &&
        (path === r.routePath || path.startsWith(`${r.routePath}/`)) &&
        (r.routeMethod === "ANY" ||
          r.routeMethod === method ||
          (method === "HEAD" && r.routeMethod === "GET")),
    )
    .sort((a, b) => b.routePath!.length - a.routePath!.length);
  return hits[0] ? { integrationId: hits[0].id, prefix: hits[0].routePath! } : null;
}
