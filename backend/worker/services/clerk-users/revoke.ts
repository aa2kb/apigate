import { and, eq, or, isNull, gt } from "drizzle-orm";

import { apiTokens } from "../../../db/schema";
import { now } from "../../lib/time";
import type { ServiceTransaction } from "../service-transaction";

/** Expire all active credentials belonging to the account. */
export async function revoke(db: ServiceTransaction, userId: string): Promise<void> {
  const at = now();
  await db
    .update(apiTokens)
    .set({ expiresAt: at })
    .where(
      and(
        eq(apiTokens.userId, userId),
        or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, at)),
      ),
    );
}
