import type { Context } from "hono";

import { hostOrigin } from "../../lib/host-origin";
import type { TeamDomainsSchema } from "../../schemas-domains";
import * as domains from "../../services/team-domains";
import { teamHost } from "../../services/team-gateway";
import * as slugs from "../../services/team-slugs";
import type { AppEnv } from "../../types";
import { currentGateway } from "./current-gateway";
import { customDomainDto } from "./custom-domain-dto";

/** Combine a gateway’s addresses with the remaining team-wide custom domain capacity. */
export async function domainsView(
  c: Context<AppEnv>,
): Promise<ReturnType<typeof TeamDomainsSchema.parse>> {
  const { db, team } = c.var;
  const [gateway, all] = await Promise.all([currentGateway(c), domains.listDomains(db, team.id)]);
  const host = teamHost(gateway.slug, c.env.GATEWAY_BASE_DOMAIN);
  const owned = all.filter((d) => d.gatewayId === gateway.id);
  const primaryHost = owned.find((d) => d.isPrimary && d.status === "active")?.hostname ?? host;
  return {
    nextAllowedAt: slugs.nextAllowedAt(gateway.slugChangedAt),
    slug: gateway.slug,
    teamHost: host,
    primaryHost,
    gatewayOrigin: hostOrigin(c.env.PUBLIC_URL, primaryHost),
    cnameTarget: c.env.SAAS_CNAME_TARGET,
    maxCustomDomains: domains.MAX_CUSTOM_DOMAINS - (all.length - owned.length),
    customDomains: owned.map((row) => customDomainDto(row)),
  };
}
