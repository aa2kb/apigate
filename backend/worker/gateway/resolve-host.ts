import { eq } from "drizzle-orm";

import type { Db } from "../../db/client";
import { gateways } from "../../db/schema";
import { slugFromHost } from "../lib/slug-from-host";
import { findDomainByHost } from "../services/team-domains";
import type { Bindings } from "../types";
import { isAppHost } from "./is-app-host";

export type HostMatch =
  | { kind: "app" }
  | { kind: "team"; teamId: string; gatewayId: string }
  | { kind: "unknown" };

/** Decides what a request's host is: the APIGate app, a team's gateway, or unknown (docs/team-domains.md). */
export async function resolveHost(
  db: Db,
  env: Pick<Bindings, "PUBLIC_URL" | "APP_URL" | "GATEWAY_BASE_DOMAIN" | "UNKNOWN_HOSTS">,
  host: string,
): Promise<HostMatch> {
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
