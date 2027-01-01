import { and, eq, lt } from "drizzle-orm";

import { transaction } from "../../../db/client";
import type { Db } from "../../../db/client";
import { identitySettings, profileFields, userRequests } from "../../../db/schema";
import { DAY } from "../../lib/time";
import { recordAudit } from "../audit";

/** How many days a team keeps its users' data, and who chose it. */
export type RetentionChange = {
  readonly teamId: string;
  readonly actorUserId: string;
  readonly days: number;
};

/** Changes how long a team keeps its users' data and removes what is older already. */
export async function setRetention(db: Db, change: RetentionChange): Promise<void> {
  const { actorUserId, days, teamId } = change;
  const cutoff = Date.now() - days * DAY;
  await transaction(db, (tx) => [
    tx
      .insert(identitySettings)
      .values({ teamId, days })
      .onConflictDoUpdate({ target: identitySettings.teamId, set: { days } }),
    tx
      .delete(userRequests)
      .where(and(eq(userRequests.teamId, teamId), lt(userRequests.at, cutoff))),
    tx
      .delete(profileFields)
      .where(and(eq(profileFields.teamId, teamId), lt(profileFields.at, cutoff))),
  ]);
  await recordAudit(db, { teamId, actorUserId, action: "users.retention", metadata: { days } });
}
