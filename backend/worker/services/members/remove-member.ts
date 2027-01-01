import { eq, and, ne } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamRole } from "../../../db/schema";
import { teams, teamMembers } from "../../../db/schema";
import { conflict } from "../../lib/errors";
import { getRole } from "./get-role";
import { keepsAnOwner } from "./keeps-an-owner";
import { oneMember } from "./one-member";
import { ownerCount } from "./owner-count";
import { refused } from "./refused";

/**
 * Removes a member (or lets a member leave); the last owner can't be removed.
 * `byAdmin`: an admin is removing someone else, which must never hit an owner, even one promoted this instant.
 */
export async function removeMember(
  db: Db,
  { teamId, userId }: { teamId: string; userId: string },
  { byAdmin = false } = {},
): Promise<TeamRole> {
  return db.transaction(async (tx) => {
    await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId)).for("update");
    const current = await getRole(tx, teamId, userId);
    if (current === "owner" && (await ownerCount(tx, teamId)) <= 1) {
      throw conflict("The last owner can't leave the team");
    }
    const removed = await tx
      .delete(teamMembers)
      .where(
        and(
          oneMember(teamId, userId),
          keepsAnOwner(teamId),
          byAdmin ? ne(teamMembers.role, "owner") : undefined,
        ),
      )
      .returning({ role: teamMembers.role });
    const [member] = removed;
    if (!member) throw await refused(tx, { teamId, userId, byAdmin });
    return member.role;
  });
}
