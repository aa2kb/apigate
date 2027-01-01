import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { transaction } from "../../../db/client";
import type { User, TeamInvitation } from "../../../db/schema";
import { teamMembers, teamInvitations } from "../../../db/schema";
import { now } from "../../lib/time";
import { pendingFor } from "./pending-for";

/** Joins the team (idempotent if already a member). */
export async function acceptInvitation(
  db: Db,
  invitationId: string,
  user: User,
): Promise<TeamInvitation> {
  const inv = await pendingFor(db, invitationId, user);
  const t = now();
  await transaction(db, (tx) => [
    tx
      .insert(teamMembers)
      .values({
        teamId: inv.teamId,
        userId: user.id,
        role: inv.role,
        joinedAt: t,
        invitedBy: inv.invitedBy,
      })
      .onConflictDoNothing(),
    tx
      .update(teamInvitations)
      .set({ status: "accepted", respondedAt: t })
      .where(eq(teamInvitations.id, inv.id)),
  ]);
  return { ...inv, status: "accepted", respondedAt: t };
}
