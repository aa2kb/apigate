import { eq, and, isNull } from "drizzle-orm";

import { teamMembers, users } from "../../../db/schema";
import type { ServiceTransaction } from "../service-transaction";

/** Count active owners under the team lock. */
export async function ownerCount(db: ServiceTransaction, teamId: string): Promise<number> {
  const rows = await db
    .select({ u: teamMembers.userId })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(
      and(isNull(users.deletedAt), eq(teamMembers.teamId, teamId), eq(teamMembers.role, "owner")),
    );
  return rows.length;
}
