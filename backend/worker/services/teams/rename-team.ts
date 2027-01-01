import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { Team } from "../../../db/schema";
import { teams } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import { now } from "../../lib/time";

/** Save the trimmed name of an existing team. */
export async function renameTeam(db: Db, teamId: string, name: string): Promise<Team> {
  const [row] = await db
    .update(teams)
    .set({ name: name.trim(), updatedAt: now() })
    .where(eq(teams.id, teamId))
    .returning();
  if (!row) throw notFound("Team");
  return row;
}
