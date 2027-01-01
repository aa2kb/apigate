import { and, eq, inArray, lt } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connections, connectionTokens } from "../../../db/schema";
import { adoptLegacyTokens } from "../tokens";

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
  return rows.map(({ id }) => id);
}
