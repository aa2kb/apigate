import { eq, desc } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { ApiToken } from "../../../db/schema";
import { apiTokens } from "../../../db/schema";

/** Fetch the user's own tokens in descending creation order. */
export async function listApiTokens(db: Db, userId: string): Promise<ApiToken[]> {
  return db
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt));
}
