import { hostOf } from "../lib/host-of";
import { appOrigin } from "../lib/urls";
import type { Bindings } from "../types";

/** Our zone is the last two labels of the host custom domains point to. */
const ZONE_LABELS = 2;

/** Domains under which no team may add a custom domain: our hosts, the team domain base and our zone (apigate.dev). */
export function blockedDomains(
  env: Pick<Bindings, "PUBLIC_URL" | "APP_URL" | "GATEWAY_BASE_DOMAIN" | "SAAS_CNAME_TARGET">,
): string[] {
  const zone = env.SAAS_CNAME_TARGET.split(".").slice(-ZONE_LABELS).join(".");
  return [
    ...new Set([hostOf(env.PUBLIC_URL), hostOf(appOrigin(env)), env.GATEWAY_BASE_DOMAIN, zone]),
  ];
}
