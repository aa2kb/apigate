import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { ApiToken } from "../../../db/schema";
import { apiTokens } from "../../../db/schema";
import { notFound } from "../../lib/errors";

/** Revokes one of the user's own tokens; it stops working at once. */
export async function deleteApiToken(db: Db, userId: string, tokenId: string): Promise<ApiToken> {
  const [row] = await db
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId)))
    .returning();
  if (!row) throw notFound("Token");
  return row;
}
