import { eq } from "drizzle-orm";

/** Decides what a request's host is: the APIGate app, a team's gateway, or unknown (docs/team-domains.md). */
import type { Db } from "../../db/client";
import { gateways } from "../../db/schema";
import { hostOf, slugFromHost } from "../lib/hostnames";
import { appOrigin } from "../lib/urls";
import { findDomainByHost } from "../services/team-domains";
import type { Bindings } from "../types";

export type HostMatch =
  | { kind: "app" }
  | { kind: "team"; teamId: string; gatewayId: string }
  | { kind: "unknown" };

/** True for our own hosts: the public URL host, its www and the web app's host. */
export function isAppHost(host: string, env: Pick<Bindings, "PUBLIC_URL" | "APP_URL">): boolean {
  const apex = hostOf(env.PUBLIC_URL);
  return host === apex || host === `www.${apex}` || host === hostOf(appOrigin(env));
}

/** Domains under which no team may add a custom domain: our hosts, the team domain base and our zone (apigate.dev). */
export function blockedDomains(
  env: Pick<Bindings, "PUBLIC_URL" | "APP_URL" | "GATEWAY_BASE_DOMAIN" | "SAAS_CNAME_TARGET">,
): string[] {
  const zone = env.SAAS_CNAME_TARGET.split(".").slice(-2).join(".");
  return [
    ...new Set([hostOf(env.PUBLIC_URL), hostOf(appOrigin(env)), env.GATEWAY_BASE_DOMAIN, zone]),
  ];
}

export async function resolveHost(db: Db, env: Bindings, host: string): Promise<HostMatch> {
  if (isAppHost(host, env)) return { kind: "app" };
  const slug = slugFromHost(host, env.GATEWAY_BASE_DOMAIN);
  if (slug) {
    // The proxy may roll out before the backend applies additive gateway migrations.
    const team = await db.query.gateways.findFirst({
      where: eq(gateways.slug, slug),
      columns: { id: true, teamId: true },
    });
    return team ? { kind: "team", teamId: team.teamId, gatewayId: team.id } : { kind: "unknown" };
  }
  const domain = await findDomainByHost(db, host);
  if (domain?.gatewayId) {
    return { kind: "team", teamId: domain.teamId, gatewayId: domain.gatewayId };
  }
  // Production rejects every other host; locally (127.0.0.1 aliases) they open the app.
  return env.UNKNOWN_HOSTS === "reject" ? { kind: "unknown" } : { kind: "app" };
}
