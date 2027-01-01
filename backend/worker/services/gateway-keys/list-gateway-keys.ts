import { eq, desc } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { GatewayKey } from "../../../db/schema";
import { gatewayKeys } from "../../../db/schema";

/** Return the team’s keys newest first. */
export async function listGatewayKeys(db: Db, teamId: string): Promise<GatewayKey[]> {
  return db
    .select()
    .from(gatewayKeys)
    .where(eq(gatewayKeys.teamId, teamId))
    .orderBy(desc(gatewayKeys.createdAt));
}
