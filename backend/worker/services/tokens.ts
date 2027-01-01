import { and, eq, inArray, lt, sql } from "drizzle-orm";

import type { Db } from "../../db/client";
import { isReadDatabase } from "../../db/read";
import { connections, connectionTokens } from "../../db/schema";
import type { OAuthTokenRow } from "../../db/schema";
import type { Cipher } from "../lib/crypto";
import { now } from "../lib/time";
import type { AccountInfo, TokenSet } from "../providers/types";

/** Consecutive refresh failures before a connection needs a reconnect. */
export const MAX_REFRESH_FAILURES = 3;

export type DecryptedTokens = {
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  expiresAt: number;
};

/**
 * Takes over tokens saved in the legacy oauth_tokens table (written by the previous version while migration 0007 and the deploy overlapped,
 * or newer than the copy the migration made). Only a token that is newer than the one in connection_tokens replaces it.
 * One connection, or every connection when `connectionId` is left out.
 */
export async function adoptLegacyTokens(db: Db, connectionId?: string): Promise<void> {
  if (isReadDatabase(db)) return;
  const only = connectionId ? sql`AND o.integration_id = ${connectionId}` : sql``;
  const result = await db.execute(sql`
    INSERT INTO connection_tokens (connection_id, access_token_enc, refresh_token_enc, token_type, access_expires_at, refreshed_at, refresh_failures, last_error, key_version)
    SELECT o.integration_id, o.access_token_enc, o.refresh_token_enc, o.token_type, o.access_expires_at, o.refreshed_at, o.refresh_failures, o.last_error, o.key_version
    FROM oauth_tokens o WHERE o.integration_id IN (SELECT id FROM connections) ${only}
    ON CONFLICT(connection_id) DO UPDATE SET access_token_enc = excluded.access_token_enc, refresh_token_enc = excluded.refresh_token_enc, token_type = excluded.token_type,
      access_expires_at = excluded.access_expires_at, refreshed_at = excluded.refreshed_at, refresh_failures = excluded.refresh_failures, last_error = excluded.last_error, key_version = excluded.key_version
    WHERE excluded.refreshed_at > connection_tokens.refreshed_at`);
  if ((result.rowCount ?? 0) > 0) {
    await db.execute(
      sql`UPDATE connections SET status = 'connected' WHERE status = 'ready' AND id IN (SELECT connection_id FROM connection_tokens)`,
    );
  }
}

export async function getTokenRow(
  db: Db,
  connectionId: string,
): Promise<OAuthTokenRow | undefined> {
  await adoptLegacyTokens(db, connectionId);
  return db.query.connectionTokens.findFirst({
    where: eq(connectionTokens.connectionId, connectionId),
  });
}

export async function decryptTokens(row: OAuthTokenRow, cipher: Cipher): Promise<DecryptedTokens> {
  return {
    accessToken: await cipher.decrypt(row.accessTokenEnc),
    refreshToken: row.refreshTokenEnc ? await cipher.decrypt(row.refreshTokenEnc) : null,
    tokenType: row.tokenType,
    expiresAt: row.accessExpiresAt,
  };
}

/**
 * Saves a new token set (encrypted). Keeps the old refresh token if the provider
 * didn't return a new one. Resets the failure counter.
 */
export async function saveTokens(
  db: Db,
  connectionId: string,
  tokens: TokenSet,
  cipher: Cipher,
  previousRefreshToken: string | null = null,
): Promise<DecryptedTokens> {
  const t = now();
  const refreshToken = tokens.refreshToken ?? previousRefreshToken;
  const values = {
    accessTokenEnc: await cipher.encrypt(tokens.accessToken),
    refreshTokenEnc: refreshToken ? await cipher.encrypt(refreshToken) : null,
    tokenType: tokens.tokenType,
    accessExpiresAt: t + tokens.expiresIn * 1000,
    refreshedAt: t,
    refreshFailures: 0,
    lastError: null,
    keyVersion: cipher.version,
  };
  await db
    .insert(connectionTokens)
    .values({ connectionId, ...values })
    .onConflictDoUpdate({ target: connectionTokens.connectionId, set: values });
  return {
    accessToken: tokens.accessToken,
    refreshToken,
    tokenType: tokens.tokenType,
    expiresAt: values.accessExpiresAt,
  };
}

/** Marks a successful connection and stores the account the token belongs to. */
export async function markConnected(
  db: Db,
  connectionId: string,
  account: AccountInfo,
): Promise<void> {
  const t = now();
  await db
    .update(connections)
    .set({
      status: "connected",
      connectedAt: t,
      updatedAt: t,
      accountUserId: account.userId ?? null,
      accountName: account.name ?? null,
      accountEmail: account.email ?? null,
    })
    .where(eq(connections.id, connectionId));
}

/** Records a failed refresh; returns true when the connection now needs a reconnect. */
export async function recordRefreshFailure(
  db: Db,
  connectionId: string,
  message: string,
  fatal = false,
): Promise<boolean> {
  const row = await getTokenRow(db, connectionId);
  const failures = (row?.refreshFailures ?? 0) + 1;
  await db
    .update(connectionTokens)
    .set({ refreshFailures: failures, lastError: message.slice(0, 300) })
    .where(eq(connectionTokens.connectionId, connectionId));
  const needsReconnect = fatal || failures >= MAX_REFRESH_FAILURES;
  if (needsReconnect) {
    await db
      .update(connections)
      .set({ status: "needs_reconnect", updatedAt: now() })
      .where(eq(connections.id, connectionId));
  }
  return needsReconnect;
}

export async function deleteTokens(db: Db, connectionId: string): Promise<void> {
  await db.delete(connectionTokens).where(eq(connectionTokens.connectionId, connectionId));
}

/** Connected connections whose access token expires before `before` (epoch ms). */
export async function findExpiringConnectionIds(db: Db, before: number): Promise<string[]> {
  await adoptLegacyTokens(db);
  const rows = await db
    .select({ id: connectionTokens.connectionId })
    .from(connectionTokens)
    .innerJoin(connections, eq(connections.id, connectionTokens.connectionId))
    .where(
      and(lt(connectionTokens.accessExpiresAt, before), inArray(connections.status, ["connected"])),
    );
  return rows.map((r) => r.id);
}
