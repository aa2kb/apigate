import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { ApiToken } from "../../../db/schema";
import { users, apiTokens } from "../../../db/schema";
import { badRequest, HttpError } from "../../lib/errors";
import { sha256Hex } from "../../lib/hash";
import { randomSecret, newId } from "../../lib/ids";
import { requirePresent } from "../../lib/require-present";
import { now } from "../../lib/time";

export const TOKEN_PREFIX = "apt_";

/** Creates a token for `userId`; the full secret is returned only here. */
export async function createApiToken(
  db: Db,
  input: { userId: string; name: string; expiresAt: number | null },
): Promise<{ token: string; record: ApiToken }> {
  if (input.expiresAt !== null && input.expiresAt <= now()) {
    throw badRequest("Expiry must be in the future");
  }
  const token = `${TOKEN_PREFIX}${randomSecret(32)}`;
  const tokenHash = await sha256Hex(token);
  return db.transaction(async (tx) => {
    const [owner] = await tx.select().from(users).where(eq(users.id, input.userId)).for("update");
    if (!owner || owner.banned || owner.deletedAt !== null) {
      throw new HttpError(401, "unauthorized", "Sign in required");
    }
    const [record] = await tx
      .insert(apiTokens)
      .values({
        id: newId("at"),
        userId: input.userId,
        name: input.name.trim(),
        prefix: token.slice(0, 12),
        tokenHash,
        createdAt: now(),
        expiresAt: input.expiresAt,
      })
      .returning();
    return { token, record: requirePresent(record, "new token") };
  });
}
