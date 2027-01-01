import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { transaction } from "../../../db/client";
import type { TeamDomain } from "../../../db/schema";
import { teamDomains } from "../../../db/schema";
import { conflict } from "../../lib/errors";
import { defaultGatewayId } from "../../lib/ids";
import { now } from "../../lib/time";
import type { DomainTarget } from "./get-domain";
import { getDomain } from "./get-domain";

/** Makes an active domain the one shown in router URLs; the others stop being primary. */
export async function setPrimary(
  db: Db,
  { teamId, domainId, gatewayId = defaultGatewayId(teamId) }: DomainTarget,
): Promise<TeamDomain> {
  const domain = await getDomain(db, { teamId, domainId, gatewayId });
  if (domain.status !== "active") throw conflict("Only an active domain can be primary");
  const t = now();
  await transaction(db, (tx) => [
    tx
      .update(teamDomains)
      .set({ isPrimary: false, updatedAt: t })
      .where(and(eq(teamDomains.teamId, teamId), eq(teamDomains.gatewayId, gatewayId))),
    tx
      .update(teamDomains)
      .set({ isPrimary: true, updatedAt: t })
      .where(eq(teamDomains.id, domainId)),
  ]);
  return { ...domain, isPrimary: true, updatedAt: t };
}
