import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamDomain } from "../../../db/schema";
import { teamDomains } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import { defaultGatewayId } from "../../lib/ids";

export type DomainTarget = { teamId: string; domainId: string; gatewayId?: string };

/** Look up a domain owned by the selected gateway and team. */
export async function getDomain(
  db: Db,
  { teamId, domainId, gatewayId = defaultGatewayId(teamId) }: DomainTarget,
): Promise<TeamDomain> {
  const row = await db.query.teamDomains.findFirst({
    where: and(
      eq(teamDomains.gatewayId, gatewayId),
      eq(teamDomains.id, domainId),
      eq(teamDomains.teamId, teamId),
    ),
  });
  if (!row) throw notFound("Domain");
  return row;
}
