import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { teamInvitations } from "../../../db/schema";
import type { InvitationView } from "./list-pending";
import { listPending } from "./list-pending";

/** Pending, unexpired invitations sent to this email. */
export async function listInvitationsForEmail(db: Db, email: string): Promise<InvitationView[]> {
  return listPending(db, eq(teamInvitations.email, email.toLowerCase()));
}
