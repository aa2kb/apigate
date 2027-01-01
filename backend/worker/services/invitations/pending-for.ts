import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { User, TeamInvitation } from "../../../db/schema";
import { teamInvitations } from "../../../db/schema";
import { notFound, conflict, HttpError } from "../../lib/errors";
import { now } from "../../lib/time";

/** Loads a pending invitation addressed to this user. */
export async function pendingFor(
  db: Db,
  invitationId: string,
  user: User,
): Promise<TeamInvitation> {
  const inv = await db.query.teamInvitations.findFirst({
    where: eq(teamInvitations.id, invitationId),
  });
  if (!inv || inv.email !== user.email.toLowerCase()) throw notFound("Invitation");
  if (inv.status !== "pending") throw conflict(`This invitation was already ${inv.status}`);
  if (inv.expiresAt <= now()) throw new HttpError(409, "expired", "This invitation has expired");
  return inv;
}
