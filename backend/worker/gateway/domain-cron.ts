import { createDb } from "../../db/client";
import { now } from "../lib/time";
import { saasClient } from "../services/cloudflare-saas";
import { expireDomain, isStale, listPendingDomains, refreshDomain } from "../services/team-domains";
import { writeLog } from "../write-log";

type DomainBindings = Parameters<typeof createDb>[0] & Parameters<typeof saasClient>[0];

export type DomainCronSummary = {
  checked: number;
  active: number;
  expired: number;
  failed: number;
};

/** Hourly: re-check pending custom domains; give up on those pending for more than 7 days. */
export async function checkPendingDomains(env: DomainBindings): Promise<DomainCronSummary> {
  const summary: DomainCronSummary = { checked: 0, active: 0, expired: 0, failed: 0 };
  if (env.SAAS_MODE !== "simulate" && !env.CF_SAAS_TOKEN) return summary;
  const db = createDb(env);
  const saas = saasClient(env);
  const at = now();
  for (const domain of await listPendingDomains(db)) {
    summary.checked++;
    try {
      const fresh = await refreshDomain(db, saas, domain);
      if (fresh.status === "active") summary.active++;
      else if (fresh.status === "pending" && isStale(fresh, at)) {
        await expireDomain(db, saas, fresh);
        summary.expired++;
      }
    } catch (error) {
      summary.failed++;
      writeLog({ level: "error", operation: "domains.check", error, traceId: domain.id });
    }
  }
  writeLog({ level: "log", result: { event: "domain_check_cron", ...summary } });
  return summary;
}
