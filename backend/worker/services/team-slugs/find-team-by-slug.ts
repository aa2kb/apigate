import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { teams } from "../../../db/schema";

/** Locate a team by its default gateway label. */
export async function findTeamBySlug(db: Db, slug: string): Promise<{ id: string } | undefined> {
  return db.query.teams.findFirst({ where: eq(teams.slug, slug), columns: { id: true } });
}
