import type { TeamDomain } from "../../../db/schema";
import type { SaasHostname } from "../cloudflare-saas";

/** Project a provider response into the fields persisted for both new and refreshed domains. */
export function statusFields(
  cf: SaasHostname,
  t: number,
): Pick<TeamDomain, "status" | "sslStatus" | "errors" | "updatedAt" | "checkedAt"> {
  return {
    status: cf.status,
    sslStatus: cf.sslStatus,
    errors: cf.errors.length > 0 ? cf.errors : null,
    updatedAt: t,
    checkedAt: t,
  };
}
