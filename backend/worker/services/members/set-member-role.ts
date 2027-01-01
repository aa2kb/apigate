import { eq, and } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamRole } from "../../../db/schema";
import { teams, teamMembers } from "../../../db/schema";
import { conflict } from "../../lib/errors";
import { getRole } from "./get-role";
import { keepsAnOwner } from "./keeps-an-owner";
import { oneMember } from "./one-member";
import { ownerCount } from "./owner-count";
import { refused } from "./refused";

/** Changes a member's role; a team always keeps at least one owner. */
export async function setMemberRole(
  db: Db,
  { teamId, userId }: { teamId: string; userId: string },
  role: TeamRole,
): Promise<void> {
  return db.transaction(async (tx) => {
    await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId)).for("update");
    const current = await getRole(tx, teamId, userId);
    if (current === "owner" && role !== "owner" && (await ownerCount(tx, teamId)) <= 1) {
      throw conflict("A team needs at least one owner");
    }
    const changed = await tx
      .update(teamMembers)
      .set({ role })
      .where(and(oneMember(teamId, userId), role === "owner" ? undefined : keepsAnOwner(teamId)))
      .returning({ userId: teamMembers.userId });
    if (changed.length === 0) throw await refused(tx, { teamId, userId });
  });
}
