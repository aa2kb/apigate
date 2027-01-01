import type { Db } from "../../../db/client";
import type { Team } from "../../../db/schema";
import type { Bindings } from "../../types";
import { primaryDomain } from "../team-domains";
import { teamHost } from "./team-host";

/** Host shown in router URLs: the active primary custom domain, else the team domain. */
export async function primaryHost(
  db: Db,
  env: Bindings,
  team: Pick<Team, "id" | "slug">,
): Promise<string> {
  const primary = await primaryDomain(db, team.id);
  return primary?.hostname ?? teamHost(team.slug, env.GATEWAY_BASE_DOMAIN);
}
