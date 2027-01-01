import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { teamDomains } from "../../../db/schema";
import { defaultGatewayId } from "../../lib/ids";
import { now } from "../../lib/time";

/** Stops using the custom domain for router URLs (the team domain becomes primary again). */
export async function clearPrimary(
  db: Db,
  teamId: string,
  gatewayId = defaultGatewayId(teamId),
): Promise<void> {
  await db
    .update(teamDomains)
    .set({ isPrimary: false, updatedAt: now() })
    .where(and(eq(teamDomains.teamId, teamId), eq(teamDomains.gatewayId, gatewayId)));
}
