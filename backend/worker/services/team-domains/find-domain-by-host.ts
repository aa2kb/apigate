import { and, eq, ne } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamDomain } from "../../../db/schema";
import { teamDomains } from "../../../db/schema";

/** The team whose custom domain this is (any status but failed), or undefined. */
export async function findDomainByHost(
  db: Db,
  hostname: string,
): Promise<Pick<TeamDomain, "teamId" | "gatewayId"> | undefined> {
  return db.query.teamDomains.findFirst({
    where: and(eq(teamDomains.hostname, hostname), ne(teamDomains.status, "failed")),
    columns: { teamId: true, gatewayId: true },
  });
}
