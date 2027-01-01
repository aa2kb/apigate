import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamDomain } from "../../../db/schema";
import { teamDomains } from "../../../db/schema";
import type { SaasClient } from "../cloudflare-saas";

/** Removes the domain from Cloudflare and from the team. */
export async function removeDomain(db: Db, saas: SaasClient, domain: TeamDomain): Promise<void> {
  if (domain.cfHostnameId) await saas.remove(domain.cfHostnameId);
  await db.delete(teamDomains).where(eq(teamDomains.id, domain.id));
}
