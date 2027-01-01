/** Which host a team's gateway answers on (docs/team-domains.md). */
import type { Db } from "../../db/client";
import type { Team } from "../../db/schema";
import { hostOrigin } from "../lib/urls";
import type { Bindings } from "../types";
import { primaryDomain } from "./team-domains";

/** The team domain, e.g. "k3j9x2ab.apigate.dev". */
export function teamHost(slug: string, baseDomain: string): string {
  return `${slug}.${baseDomain}`;
}

/** Host shown in router URLs: the active primary custom domain, else the team domain. */
export async function primaryHost(
  db: Db,
  env: Bindings,
  team: Pick<Team, "id" | "slug">,
): Promise<string> {
  return (
    (await primaryDomain(db, team.id))?.hostname ?? teamHost(team.slug, env.GATEWAY_BASE_DOMAIN)
  );
}

/** Origin of the team's gateway, e.g. "https://api.acme.com". */
export async function gatewayOrigin(
  db: Db,
  env: Bindings,
  team: Pick<Team, "id" | "slug">,
): Promise<string> {
  return hostOrigin(env.PUBLIC_URL, await primaryHost(db, env, team));
}
