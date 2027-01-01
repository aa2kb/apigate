import { eq } from "drizzle-orm";

import type { Db } from "../../db/client";
import { connections } from "../../db/schema";
import type { Cipher } from "../lib/crypto";
import { MINUTE, now } from "../lib/time";
import { getProvider } from "../providers/registry";
import { TokenEndpointError } from "../providers/types";
import { recordAudit } from "../services/audit";
import { providerContext } from "../services/connections";
import { decryptTokens, getTokenRow, recordRefreshFailure, saveTokens } from "../services/tokens";

/** Default: a token handed to the router must stay valid at least this long. */
export const MIN_VALIDITY = 5 * MINUTE;

export type TokenResult =
  | { ok: true; accessToken: string; expiresAt: number; refreshed: boolean }
  | {
      ok: false;
      code: "not_found" | "not_connected" | "needs_reconnect" | "refresh_failed";
      message: string;
    };

function refreshFailure(error: unknown): string {
  if (error instanceof TokenEndpointError) return error.message;
  const hasProperties = typeof error === "object" || typeof error === "function";
  const message = hasProperties && error !== null && "message" in error ? error.message : undefined;
  return `Refresh failed: ${String(message ?? error)}`;
}

export type TokenDeps = {
  db: Db;
  cipher: Cipher;
  publicUrl: string;
  readOnly?: boolean;
  fetcher?: typeof fetch;
};

/** Who asked for the token: recorded in the activity log when it causes a refresh. */
export type RefreshTrigger =
  | { source: "user"; userId: string }
  | { source: "cron" }
  | { source: "gateway"; gatewayKeyId: string; reason: "expiring" | "upstream_401" };

const actorOf = (t: RefreshTrigger) => (t.source === "user" ? t.userId : null);
const detailsOf = (t: RefreshTrigger) =>
  t.source === "gateway" ? { gatewayKeyId: t.gatewayKeyId, reason: t.reason } : {};

const fail = (code: Exclude<TokenResult, { ok: true }>["code"], message: string): TokenResult => ({
  ok: false,
  code,
  message,
});

/**
 * Returns an access token valid for at least `minValidityMs`, refreshing it first if needed
 * (or always, with `force`). Must only run inside the connection's Durable Object, because
 * Many providers issue single-use refresh tokens: two refreshes at the same time would break the connection.
 */
export async function ensureFreshToken(
  deps: TokenDeps,
  connectionId: string,
  trigger: RefreshTrigger,
  minValidityMs = MIN_VALIDITY,
  force = false,
): Promise<TokenResult> {
  const { db, cipher } = deps;
  const connection = await db.query.connections.findFirst({
    where: eq(connections.id, connectionId),
  });
  if (!connection) return fail("not_found", "Connection not found");
  const row = await getTokenRow(db, connectionId);
  if (!row) return fail("not_connected", "This connection isn't signed in yet");
  if (connection.status === "needs_reconnect" && !force) {
    return fail("needs_reconnect", "The connection expired. Reconnect the connection.");
  }

  const current = await decryptTokens(row, cipher);
  // Do not spend a single-use refresh token while its replacement cannot be saved.
  if (deps.readOnly && (force || current.expiresAt <= now())) {
    return fail("refresh_failed", "Token refresh is temporarily paused");
  }
  if (!force && current.expiresAt - now() > (deps.readOnly ? 0 : minValidityMs)) {
    return {
      ok: true,
      accessToken: current.accessToken,
      expiresAt: current.expiresAt,
      refreshed: false,
    };
  }
  const provider = getProvider(connection.provider);
  if (!provider || !current.refreshToken) {
    return current.expiresAt > now()
      ? {
          ok: true,
          accessToken: current.accessToken,
          expiresAt: current.expiresAt,
          refreshed: false,
        }
      : fail(
          "needs_reconnect",
          "The token expired and can't be refreshed. Reconnect the connection.",
        );
  }

  try {
    const ctx = await providerContext(connection, cipher, deps.publicUrl);
    const tokens = await provider.refresh(ctx, current.refreshToken, deps.fetcher);
    const saved = await saveTokens(db, connectionId, tokens, cipher, current.refreshToken);
    if (connection.status === "needs_reconnect") {
      await db
        .update(connections)
        .set({ status: "connected", updatedAt: now() })
        .where(eq(connections.id, connectionId));
    }
    await recordAudit(db, {
      teamId: connection.teamId,
      actorUserId: actorOf(trigger),
      source: trigger.source,
      action: "token.refreshed",
      targetId: connectionId,
      metadata: {
        ...detailsOf(trigger),
        connectionId,
        name: connection.name,
        expiresAt: saved.expiresAt,
      },
    });
    return {
      ok: true,
      accessToken: saved.accessToken,
      expiresAt: saved.expiresAt,
      refreshed: true,
    };
  } catch (error) {
    const message = refreshFailure(error);
    const needsReconnect = await recordRefreshFailure(db, connectionId, message);
    await recordAudit(db, {
      teamId: connection.teamId,
      actorUserId: actorOf(trigger),
      source: trigger.source,
      action: needsReconnect ? "connection.needs_reconnect" : "token.refresh_failed",
      targetId: connectionId,
      metadata: { ...detailsOf(trigger), connectionId, name: connection.name, message },
    });
    if (current.expiresAt - now() > 0 && !force) {
      return {
        ok: true,
        accessToken: current.accessToken,
        expiresAt: current.expiresAt,
        refreshed: false,
      };
    }
    return fail(needsReconnect ? "needs_reconnect" : "refresh_failed", message);
  }
}
