import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { teams } from "../../../db/schema";

/** Deletes the team; members, invitations, integrations, tokens and keys cascade. */
export async function deleteTeam(db: Db, teamId: string): Promise<void> {
  await db.delete(teams).where(eq(teams.id, teamId));
}
