import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import type { Db } from "../../db/client";
import { apiTokens, users, type ApiToken, type User } from "../../db/schema";
import { clerkOwnerDisabled } from "../auth/token-owner";
import { badRequest, HttpError, notFound } from "../lib/errors";
import { sha256Hex } from "../lib/hash";
import { newId, randomSecret } from "../lib/ids";
import { MINUTE, now } from "../lib/time";

export const TOKEN_PREFIX = "apt_";

export type ApiTokenDto = Omit<ApiToken, "tokenHash">;

export function toTokenDto({ tokenHash: _hash, ...rest }: ApiToken): ApiTokenDto {
  return rest;
}

/** Creates a token for `userId`; the full secret is returned only here. */
export async function createApiToken(db: Db, input: { userId: string; name: string; expiresAt: number | null }): Promise<{ token: string; record: ApiToken }> {
  if (input.expiresAt !== null && input.expiresAt <= now()) throw badRequest("Expiry must be in the future");
  const token = `${TOKEN_PREFIX}${randomSecret(32)}`;
  const tokenHash = await sha256Hex(token);
  return db.transaction(async tx => {
    const [owner] = await tx.select().from(users).where(eq(users.id, input.userId)).for("update");
    if (!owner || owner.banned || owner.deletedAt !== null) throw new HttpError(401, "unauthorized", "Sign in required");
    const [record] = await tx.insert(apiTokens)
    .values({ id: newId("at"), userId: input.userId, name: input.name.trim(), prefix: token.slice(0, 12), tokenHash, createdAt: now(), expiresAt: input.expiresAt })
    .returning();
    return { token, record };
  });
}

export function listApiTokens(db: Db, userId: string): Promise<ApiToken[]> {
  return db.select().from(apiTokens).where(eq(apiTokens.userId, userId)).orderBy(desc(apiTokens.createdAt));
}

/** Revokes one of the user's own tokens; it stops working at once. */
export async function deleteApiToken(db: Db, userId: string, tokenId: string): Promise<ApiToken> {
  const [row] = await db.delete(apiTokens).where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId))).returning();
  if (!row) throw notFound("Token");
  return row;
}

/** The owner of a valid, unexpired token (null otherwise). Updates last_used_at at most every 5 minutes. */
export async function userForApiToken(db: Db, token: string, options: { readOnly: boolean; clerkSecret?: string }): Promise<User | null> {
  const row = await db.query.apiTokens.findFirst({ where: eq(apiTokens.tokenHash, await sha256Hex(token)) });
  if (!row || (row.expiresAt !== null && row.expiresAt <= now())) return null;
  const owner = await db.query.users.findFirst({ where: eq(users.id, row.userId) });
  if (!owner?.clerkUserId || owner.banned || owner.deletedAt !== null) return null;

  // Offline JWT-only installations have no Backend API credential. Hosted
  // instances always supply one. Check only after local token validation.
  if (options.clerkSecret && await clerkOwnerDisabled(owner.clerkUserId, options.clerkSecret)) {
    if (!options.readOnly) {
      const at = now();
      await db.update(apiTokens).set({ expiresAt: at }).where(and(
        eq(apiTokens.userId, owner.id), or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, at)),
      ));
    }
    return null;
  }
  const t = now();
  if (row.expiresAt !== null && row.expiresAt <= t) return null;
  if (!options.readOnly && (!row.lastUsedAt || t - row.lastUsedAt >= 5 * MINUTE)) await db.update(apiTokens).set({ lastUsedAt: t }).where(eq(apiTokens.id, row.id));
  return owner;
}
