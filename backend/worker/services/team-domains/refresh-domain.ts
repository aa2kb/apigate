import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import type { TeamDomain } from "../../../db/schema";
import { teamDomains } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import { now } from "../../lib/time";
import type { SaasClient } from "../cloudflare-saas";
import { statusFields } from "./status-fields";

/** Reads the latest status from Cloudflare. A hostname Cloudflare no longer has becomes failed. */
export async function refreshDomain(
  db: Db,
  saas: SaasClient,
  domain: TeamDomain,
): Promise<TeamDomain> {
  const cf = domain.cfHostnameId ? await saas.get(domain.cfHostnameId) : null;
  const fields = cf
    ? statusFields(cf, now())
    : {
        status: "failed" as const,
        sslStatus: null,
        errors: ["Not found in Cloudflare. Remove it and add it again."],
        updatedAt: now(),
        checkedAt: now(),
      };
  const isPrimary = fields.status === "active" ? domain.isPrimary : false;
  const [row] = await db
    .update(teamDomains)
    .set({ ...fields, isPrimary })
    .where(eq(teamDomains.id, domain.id))
    .returning();
  if (!row) throw notFound("Domain");
  return row;
}
