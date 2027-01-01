import { and, eq, lt } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamDomain } from "../../../db/schema";
import { teamDomains } from "../../../db/schema";
import { now } from "../../lib/time";
import type { SaasClient } from "../cloudflare-saas";
import { removeHostname } from "../remove-hostname";
import { PENDING_TTL } from "./is-stale";

/** Gives up on a domain that never pointed to us: removed from Cloudflare, kept as failed so the team sees why. */
export async function expireDomain(db: Db, saas: SaasClient, domain: TeamDomain): Promise<void> {
  if (domain.cfHostnameId) await removeHostname(saas, domain.cfHostnameId);
  await db
    .update(teamDomains)
    .set({
      status: "failed",
      cfHostnameId: null,
      isPrimary: false,
      errors: ["The CNAME wasn't found within 7 days. Remove it and add it again."],
      updatedAt: now(),
    })
    .where(and(eq(teamDomains.id, domain.id), lt(teamDomains.createdAt, now() - PENDING_TTL)));
}
