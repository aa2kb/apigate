import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { User, TeamInvitation } from "../../../db/schema";
import { teamInvitations } from "../../../db/schema";
import { now } from "../../lib/time";
import { pendingFor } from "./pending-for";

/** Mark the recipient’s pending invitation declined and return its previous state. */
export async function declineInvitation(
  db: Db,
  invitationId: string,
  user: User,
): Promise<TeamInvitation> {
  const inv = await pendingFor(db, invitationId, user);
  await db
    .update(teamInvitations)
    .set({ status: "declined", respondedAt: now() })
    .where(eq(teamInvitations.id, inv.id));
  return inv;
}
