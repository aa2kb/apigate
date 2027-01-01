import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { Team, TeamRole } from "../../../db/schema";
import { teams, teamMembers } from "../../../db/schema";

export type Membership = { team: Team; role: TeamRole };

/** Teams the user belongs to, oldest first. */
export async function listMemberships(db: Db, userId: string): Promise<Membership[]> {
  const rows = await db
    .select({ team: teams, role: teamMembers.role })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(eq(teamMembers.userId, userId))
    .orderBy(teams.createdAt);
  return rows;
}
