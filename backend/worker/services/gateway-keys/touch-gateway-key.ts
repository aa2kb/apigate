import { and, eq, or, isNull, lt } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { gatewayKeys } from "../../../db/schema";
import { now, MINUTE } from "../../lib/time";

/** Updates last_used_at at most once a minute. */
export async function touchGatewayKey(db: Db, keyId: string): Promise<void> {
  const t = now();
  await db
    .update(gatewayKeys)
    .set({ lastUsedAt: t })
    .where(
      and(
        eq(gatewayKeys.id, keyId),
        or(isNull(gatewayKeys.lastUsedAt), lt(gatewayKeys.lastUsedAt, t - MINUTE)),
      ),
    );
}
