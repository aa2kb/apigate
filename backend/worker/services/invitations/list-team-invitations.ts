import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { teamInvitations } from "../../../db/schema";
import type { InvitationView } from "./list-pending";
import { listPending } from "./list-pending";

/** Pending invitations of a team. */
export async function listTeamInvitations(db: Db, teamId: string): Promise<InvitationView[]> {
  return listPending(db, eq(teamInvitations.teamId, teamId));
}
