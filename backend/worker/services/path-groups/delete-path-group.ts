import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { pathGroups } from "../../../db/schema";
import type { PathGroupRow } from "../../../db/schema";
import { notFound } from "../../lib/errors";

/** Deletes a group of the team and returns it. */
export async function deletePathGroup(
  db: Db,
  teamId: string,
  groupId: string,
): Promise<PathGroupRow> {
  const [row] = await db
    .delete(pathGroups)
    .where(and(eq(pathGroups.id, groupId), eq(pathGroups.teamId, teamId)))
    .returning();
  if (!row) throw notFound("Group");
  return row;
}
