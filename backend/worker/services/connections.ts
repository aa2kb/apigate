import { and, asc, desc, eq, inArray } from "drizzle-orm";

import type { Db } from "../../db/client";
import { connectionTokens, connections, integrations } from "../../db/schema";
import type { Connection, OAuthTokenRow } from "../../db/schema";
import { encryptedLength } from "../lib/crypto";
import type { Cipher } from "../lib/crypto";
import { badRequest, conflict, notFound } from "../lib/errors";
import { newId } from "../lib/ids";
import { requirePresent } from "../lib/require-present";
import { now } from "../lib/time";
import { callbackUrl } from "../lib/urls";
import { getProvider } from "../providers/registry";
import { isStaticProvider, staticProblem } from "../providers/static";
import type { OAuthProvider, ProviderContext } from "../providers/types";
import { adoptLegacyTokens } from "./tokens";

export type ConnectionPatch = {
  name?: string | undefined;
  clientId?: string | undefined;
  clientSecret?: string | undefined;
  providerConfig?: Record<string, string> | null | undefined;
};

export type ConnectionEndpoint = { id: string; name: string };

/** Public shape of a connection (never includes secrets or tokens). */
export type ConnectionDto = {
  id: string;
  teamId: string;
  provider: string;
  name: string;
  status: Connection["status"];
  clientIdHint: string | null;
  /** Lengths of the saved client ID and secret, so the UI can show the same number of dots. */
  clientIdLength: number | null;
  clientSecretLength: number | null;
  hasClientSecret: boolean;
  providerConfig: Record<string, string> | null;
  /** Host of the allowed upstream URL: endpoints that use the connection must send to it. */
  allowedHost: string | null;
  scope: string | null;
  account: { userId: string | null; name: string | null; email: string | null } | null;
  callbackUrl: string;
  token: {
    expiresAt: number;
    refreshedAt: number;
    refreshFailures: number;
    lastError: string | null;
  } | null;
  /** The endpoints that use this connection. */
  endpoints: ConnectionEndpoint[];
  createdAt: number;
  updatedAt: number;
  connectedAt: number | null;
  lastUsedAt: number | null;
};

export function requireProvider(id: string): OAuthProvider {
  if (isStaticProvider(id)) {
    throw conflict(
      "This connection uses a saved credential: there is no sign-in, token or test call.",
    );
  }
  const provider = getProvider(id);
  if (!provider) throw badRequest(`Unknown provider "${id}"`);
  return provider;
}

/** "abcd…wxyz" so people can tell keys apart without exposing them. */
export function hint(value: string | null): string | null {
  if (!value) return null;
  return value.length <= 8 ? `…${value.slice(-2)}` : `${value.slice(0, 4)}…${value.slice(-4)}`;
}

/** Host of the connection's allowed upstream URL (providerConfig.apiBaseUrl), lower case; null when not set or not a URL. */
export function allowedHostOf(config: Connection["providerConfig"]): string | null {
  const url = config?.apiBaseUrl;
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function toConnectionDto(
  c: Connection,
  token: OAuthTokenRow | null | undefined,
  endpoints: ConnectionEndpoint[],
  publicUrl: string,
): ConnectionDto {
  return {
    id: c.id,
    teamId: c.teamId,
    provider: c.provider,
    name: c.name,
    status: c.status,
    clientIdHint: hint(c.clientId),
    clientIdLength: c.clientId ? c.clientId.length : null,
    // Static credentials show no length: the secret is never echoed, not even as dots.
    clientSecretLength: isStaticProvider(c.provider) ? null : encryptedLength(c.clientSecretEnc),
    hasClientSecret: Boolean(c.clientSecretEnc),
    providerConfig: c.providerConfig,
    allowedHost: allowedHostOf(c.providerConfig),
    scope: c.providerConfig?.scope?.trim() || null,
    account:
      c.accountUserId || c.accountName
        ? { userId: c.accountUserId, name: c.accountName, email: c.accountEmail }
        : null,
    callbackUrl: callbackUrl(publicUrl, c.teamId, c.id),
    token: token
      ? {
          expiresAt: token.accessExpiresAt,
          refreshedAt: token.refreshedAt,
          refreshFailures: token.refreshFailures,
          lastError: token.lastError,
        }
      : null,
    endpoints,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    connectedAt: c.connectedAt,
    lastUsedAt: c.lastUsedAt,
  };
}

/** True when every required field of the provider is filled in. */
export function isComplete(
  c: Pick<Connection, "provider" | "clientId" | "clientSecretEnc" | "providerConfig">,
): boolean {
  if (isStaticProvider(c.provider)) return staticProblem(c) === null;
  const provider = getProvider(c.provider);
  if (!provider || !c.clientId || !c.clientSecretEnc) return false;
  return provider.fields
    .filter((f) => f.required && f.name.startsWith("config."))
    .every((f) => Boolean(c.providerConfig?.[f.name.slice("config.".length)]));
}

function validate(patch: ConnectionPatch): void {
  if (patch.name !== undefined && !patch.name.trim()) throw badRequest("Name can't be empty");
  for (const [key, value] of Object.entries(patch.providerConfig ?? {})) {
    if (key.endsWith("Url") && value && !value.startsWith("https://")) {
      throw badRequest(`${key} must be an https:// URL`);
    }
    if (key === "apiBaseUrl" && value) {
      try {
        const url = new URL(value);
        if (url.username || url.password) throw new Error("credentials");
      } catch {
        throw badRequest("apiBaseUrl must be an https:// URL without a user name or password");
      }
    }
  }
}

const CREDENTIAL_KEYS = ["clientId", "clientSecret", "providerConfig"] as const;

/** Where the client secret gets sent, and how: every `…Url` setting and the client authentication. */
function secretDestination(provider: string, config: Connection["providerConfig"]): string {
  // A saved API key, token or password goes only to the allowed host.
  if (isStaticProvider(provider)) return JSON.stringify([allowedHostOf(config)]);
  const urls = Object.entries(config ?? {}).filter(([key, value]) => key.endsWith("Url") && value);
  return JSON.stringify([
    urls.sort(([a], [b]) => a.localeCompare(b)),
    config?.clientAuth === "basic" ? "basic" : "body",
  ]);
}

export async function createConnection(
  db: Db,
  input: {
    teamId: string;
    name: string;
    provider?: string | undefined;
    createdBy: string;
    clientId?: string | undefined;
    clientSecret?: string | undefined;
    providerConfig?: Record<string, string> | null | undefined;
  },
  cipher: Cipher,
): Promise<Connection> {
  const provider = input.provider ?? "oauth2";
  const isStatic = isStaticProvider(provider);
  if (!isStatic) requireProvider(provider);
  validate(input);
  const name = input.name.trim();
  if (!name) throw badRequest("Name can't be empty");
  const t = now();
  const row = {
    id: newId("cn"),
    teamId: input.teamId,
    provider,
    name,
    status: "draft" as Connection["status"],
    clientId: input.clientId?.trim() || null,
    clientSecretEnc: input.clientSecret?.trim()
      ? await cipher.encrypt(input.clientSecret.trim())
      : null,
    providerConfig: input.providerConfig ?? null,
    createdBy: input.createdBy,
    createdAt: t,
    updatedAt: t,
    connectedAt: isStatic ? t : null,
  };
  if (isStatic) {
    const problem = staticProblem(row);
    if (problem) throw badRequest(problem);
    row.status = "connected";
  } else if (isComplete(row)) row.status = "ready";
  const [created] = await db.insert(connections).values(row).returning();
  return requirePresent(created, "new connection");
}

/** The endpoints of a team that use each connection. */
async function usedBy(db: Db, teamId: string): Promise<Map<string, ConnectionEndpoint[]>> {
  const rows = await db
    .select({
      id: integrations.id,
      name: integrations.name,
      connectionId: integrations.connectionId,
    })
    .from(integrations)
    .where(eq(integrations.teamId, teamId))
    .orderBy(asc(integrations.name));
  const map = new Map<string, ConnectionEndpoint[]>();
  for (const r of rows) {
    if (r.connectionId) {
      map.set(r.connectionId, [...(map.get(r.connectionId) ?? []), { id: r.id, name: r.name }]);
    }
  }
  return map;
}

export async function listConnections(db: Db, teamId: string) {
  await adoptLegacyTokens(db);
  const [rows, used] = await Promise.all([
    db
      .select({ connection: connections, token: connectionTokens })
      .from(connections)
      .leftJoin(connectionTokens, eq(connectionTokens.connectionId, connections.id))
      .where(eq(connections.teamId, teamId))
      .orderBy(desc(connections.createdAt)),
    usedBy(db, teamId),
  ]);
  return rows.map((r) => ({ ...r, endpoints: used.get(r.connection.id) ?? [] }));
}

/** Loads a connection of a team with its token row and the endpoints that use it, or throws 404. */
export async function getConnection(db: Db, teamId: string, connectionId: string) {
  await adoptLegacyTokens(db, connectionId);
  const [row] = await db
    .select({ connection: connections, token: connectionTokens })
    .from(connections)
    .leftJoin(connectionTokens, eq(connectionTokens.connectionId, connections.id))
    .where(and(eq(connections.id, connectionId), eq(connections.teamId, teamId)));
  if (!row) throw notFound("Connection");
  const endpoints = await db
    .select({ id: integrations.id, name: integrations.name })
    .from(integrations)
    .where(eq(integrations.connectionId, connectionId))
    .orderBy(asc(integrations.name));
  return { ...row, endpoints };
}

/** The connections with these ids (any team): for the endpoint DTOs. */
export async function connectionsByIds(db: Db, ids: string[]): Promise<Map<string, Connection>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select()
    .from(connections)
    .where(inArray(connections.id, [...new Set(ids)]));
  return new Map(rows.map((c) => [c.id, c]));
}

/**
 * Applies a patch. Changing credentials or API settings disconnects (tokens are deleted), because tokens belong to one client and one API.
 * A change of destination without a new client secret removes the saved one, so an admin can't have it sent to a server of their choice.
 * The allowed host can't move away from endpoints that still use the connection.
 */
export async function updateConnection(
  db: Db,
  current: Connection,
  patch: ConnectionPatch,
  cipher: Cipher,
): Promise<{ connection: Connection; disconnected: boolean }> {
  const isStatic = isStaticProvider(current.provider);
  if (!isStatic) requireProvider(current.provider);
  validate(patch);
  const providerConfig =
    patch.providerConfig === undefined ? current.providerConfig : patch.providerConfig;
  const newHost = allowedHostOf(providerConfig);
  if (newHost !== allowedHostOf(current.providerConfig)) {
    const users = await db
      .select({ name: integrations.name, upstreamUrl: integrations.upstreamUrl })
      .from(integrations)
      .where(eq(integrations.connectionId, current.id));
    const stranded = users.filter((u) => u.upstreamUrl && hostOfUrl(u.upstreamUrl) !== newHost);
    if (stranded.length > 0) {
      throw conflict(
        `${stranded.length === 1 ? `Endpoint "${stranded[0]?.name}" uses` : `${stranded.length} endpoints use`} this connection on its current host. Move ${stranded.length === 1 ? "it" : "them"} to another connection first.`,
      );
    }
  }
  const keptSecret =
    secretDestination(current.provider, providerConfig) ===
    secretDestination(current.provider, current.providerConfig)
      ? current.clientSecretEnc
      : null;
  const next: Connection = {
    ...current,
    name: patch.name?.trim() ?? current.name,
    clientId: patch.clientId?.trim() ?? current.clientId,
    clientSecretEnc: patch.clientSecret
      ? await cipher.encrypt(patch.clientSecret.trim())
      : keptSecret,
    providerConfig,
    updatedAt: now(),
  };
  if (isStatic) {
    // Static credentials have no sign-in: rotating the secret keeps the connection working, and an incomplete one can't be saved.
    const problem = staticProblem(next);
    if (problem) throw badRequest(problem);
    next.status = "connected";
    next.connectedAt = current.connectedAt ?? next.updatedAt;
    const [saved] = await db
      .update(connections)
      .set(next)
      .where(eq(connections.id, current.id))
      .returning();
    if (!saved) throw notFound("Connection");
    return { connection: saved, disconnected: false };
  }
  const credentialsChanged = CREDENTIAL_KEYS.some((k) => patch[k] !== undefined);
  const wasConnected = current.status === "connected" || current.status === "needs_reconnect";
  const disconnected = credentialsChanged && wasConnected;
  if (disconnected || !isComplete(next)) next.status = isComplete(next) ? "ready" : "draft";
  else if (current.status === "draft") next.status = "ready";
  if (disconnected) {
    await db.delete(connectionTokens).where(eq(connectionTokens.connectionId, current.id));
  }
  const [row] = await db
    .update(connections)
    .set(next)
    .where(eq(connections.id, current.id))
    .returning();
  if (!row) throw notFound("Connection");
  return { connection: row, disconnected };
}

/** Deleting a connection is refused while endpoints use it: their authentication would silently disappear. */
export async function deleteConnection(db: Db, connectionId: string): Promise<void> {
  const used = await db
    .select({ name: integrations.name })
    .from(integrations)
    .where(eq(integrations.connectionId, connectionId));
  if (used.length > 0) {
    throw conflict(
      `${used.length === 1 ? `Endpoint "${used[0]?.name}" uses` : `${used.length} endpoints use`} this connection. Move ${used.length === 1 ? "it" : "them"} to another connection or to no authentication first.`,
    );
  }
  await db.delete(connections).where(eq(connections.id, connectionId));
}

export async function setConnectionStatus(
  db: Db,
  connectionId: string,
  status: Connection["status"],
): Promise<void> {
  await db
    .update(connections)
    .set({ status, updatedAt: now() })
    .where(eq(connections.id, connectionId));
}

/** Decrypted provider context of a connection. */
export async function providerContext(
  c: Pick<Connection, "clientId" | "clientSecretEnc" | "providerConfig" | "teamId" | "id">,
  cipher: Cipher,
  publicUrl: string,
): Promise<ProviderContext> {
  if (!c.clientId || !c.clientSecretEnc) throw badRequest("Add the client ID and secret first");
  return {
    clientId: c.clientId,
    clientSecret: await cipher.decrypt(c.clientSecretEnc),
    providerConfig: c.providerConfig,
    redirectUri: callbackUrl(publicUrl, c.teamId, c.id),
  };
}

export function hostOfUrl(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}
