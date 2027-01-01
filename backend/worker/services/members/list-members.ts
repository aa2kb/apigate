import { eq, and, isNull } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamRole } from "../../../db/schema";
import { users, teamMembers } from "../../../db/schema";

export type MemberRow = {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  imageUrl: string | null;
  role: TeamRole;
  joinedAt: number;
};

/** List active members in the order they joined. */
export async function listMembers(db: Db, teamId: string): Promise<MemberRow[]> {
  return db
    .select({
      userId: users.id,
      email: users.email,
      firstName: users.firstName,
      lastName: users.lastName,
      imageUrl: users.imageUrl,
      role: teamMembers.role,
      joinedAt: teamMembers.joinedAt,
    })
    .from(teamMembers)
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(and(eq(teamMembers.teamId, teamId), isNull(users.deletedAt)))
    .orderBy(teamMembers.joinedAt);
}
