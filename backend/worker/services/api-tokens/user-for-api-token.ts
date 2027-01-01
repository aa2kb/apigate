import { eq, and, isNull } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { User } from "../../../db/schema";
import { apiTokens, users } from "../../../db/schema";
import { sha256Hex } from "../../lib/hash";
import { now, MINUTE } from "../../lib/time";

/** The owner of a valid, unexpired token (null otherwise). Updates last_used_at at most every 5 minutes. */
export async function userForApiToken(
  db: Db,
  token: string,
  options: { readOnly: boolean },
): Promise<User | null> {
  // Read the token and owner in one snapshot. A ban expires sibling tokens in
  // the same transaction, so unbanning does not restore an old credential.
  const [match] = await db
    .select({
      id: apiTokens.id,
      expiresAt: apiTokens.expiresAt,
      lastUsedAt: apiTokens.lastUsedAt,
      owner: users,
    })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(
      and(
        eq(apiTokens.tokenHash, await sha256Hex(token)),
        eq(users.banned, false),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);
  const t = now();
  if (!match?.owner.clerkUserId || (match.expiresAt !== null && match.expiresAt <= t)) return null;
  if (
    !options.readOnly &&
    (match.lastUsedAt === null || match.lastUsedAt === 0 || t - match.lastUsedAt >= 5 * MINUTE)
  ) {
    await db.update(apiTokens).set({ lastUsedAt: t }).where(eq(apiTokens.id, match.id));
  }
  return match.owner;
}
