import type { Db } from "../../../db/client";
import type { SaasClient } from "../cloudflare-saas";
import { listDomains } from "./list-domains";
import { removeDomain } from "./remove-domain";

/** Removes every custom domain of a team from Cloudflare (before the team is deleted). */
export async function removeTeamDomains(db: Db, saas: SaasClient, teamId: string): Promise<void> {
  for (const domain of await listDomains(db, teamId)) await removeDomain(db, saas, domain);
}
