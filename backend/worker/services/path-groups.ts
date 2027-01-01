import { asc, eq } from "drizzle-orm";

import type { Db } from "../../db/client";
import { pathGroups } from "../../db/schema";
import type { PathGroupRow } from "../../db/schema";

/** Oldest first: the first rule that matches a path wins. */
export async function listPathGroups(db: Db, teamId: string): Promise<PathGroupRow[]> {
  return db
    .select()
    .from(pathGroups)
    .where(eq(pathGroups.teamId, teamId))
    .orderBy(asc(pathGroups.createdAt), asc(pathGroups.id));
}
