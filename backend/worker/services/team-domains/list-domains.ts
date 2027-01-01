import { eq, asc } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamDomain } from "../../../db/schema";
import { teamDomains } from "../../../db/schema";

/** All custom domains belonging to the team, in creation order. */
export async function listDomains(db: Db, teamId: string): Promise<TeamDomain[]> {
  return db.query.teamDomains.findMany({
    where: eq(teamDomains.teamId, teamId),
    orderBy: asc(teamDomains.createdAt),
  });
}
