import { eq, and } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { teams, teamMembers } from "../../../db/schema";
import type { Membership } from "./list-memberships";

/** Return a team and the role of its member, if present. */
export async function getMembership(
  db: Db,
  teamId: string,
  userId: string,
): Promise<Membership | undefined> {
  const [row] = await db
    .select({ team: teams, role: teamMembers.role })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
  return row;
}
