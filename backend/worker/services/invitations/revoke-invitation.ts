import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamInvitation } from "../../../db/schema";
import { teamInvitations } from "../../../db/schema";
import { notFound, conflict } from "../../lib/errors";
import { now } from "../../lib/time";

/** Revokes a team's pending invitation; returns it. */
export async function revokeInvitation(
  db: Db,
  teamId: string,
  invitationId: string,
): Promise<TeamInvitation> {
  const inv = await db.query.teamInvitations.findFirst({
    where: and(eq(teamInvitations.id, invitationId), eq(teamInvitations.teamId, teamId)),
  });
  if (!inv) throw notFound("Invitation");
  if (inv.status !== "pending") throw conflict(`This invitation was already ${inv.status}`);
  await db
    .update(teamInvitations)
    .set({ status: "revoked", respondedAt: now() })
    .where(eq(teamInvitations.id, inv.id));
  return inv;
}
