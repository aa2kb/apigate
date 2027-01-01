import { eq, asc } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamDomain } from "../../../db/schema";
import { teamDomains } from "../../../db/schema";

/** Pending domains, oldest first (for the hourly check). */
export async function listPendingDomains(db: Db, limit = 50): Promise<TeamDomain[]> {
  return db.query.teamDomains.findMany({
    where: eq(teamDomains.status, "pending"),
    orderBy: asc(teamDomains.createdAt),
    limit,
  });
}
