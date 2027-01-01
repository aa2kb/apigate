import { eq, and, isNull } from "drizzle-orm";

import type { TeamRole } from "../../../db/schema";
import { teamMembers, users } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import type { ServiceTransaction } from "../service-transaction";

/** Find an active team member’s role or reject a stale membership. */
export async function getRole(
  db: ServiceTransaction,
  teamId: string,
  userId: string,
): Promise<TeamRole> {
  const [row] = await db
    .select({ role: teamMembers.role })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(
      and(isNull(users.deletedAt), eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)),
    );
  if (!row) throw notFound("Member");
  return row.role;
}
