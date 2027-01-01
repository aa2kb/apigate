import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamDomain } from "../../../db/schema";
import { teamDomains } from "../../../db/schema";
import { defaultGatewayId } from "../../lib/ids";

/** The active primary custom domain, if any. */
export async function primaryDomain(
  db: Db,
  teamId: string,
  gatewayId = defaultGatewayId(teamId),
): Promise<TeamDomain | undefined> {
  return db.query.teamDomains.findFirst({
    where: and(
      eq(teamDomains.gatewayId, gatewayId),
      eq(teamDomains.teamId, teamId),
      eq(teamDomains.isPrimary, true),
      eq(teamDomains.status, "active"),
    ),
  });
}
