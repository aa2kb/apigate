import type { Db } from "../../../db/client";
import type { Team } from "../../../db/schema";
import { hostOrigin } from "../../lib/urls";
import type { Bindings } from "../../types";
import { primaryHost } from "./primary-host";

/** Origin of the team's gateway, e.g. "https://api.acme.com". */
export async function gatewayOrigin(
  db: Db,
  env: Bindings,
  team: Pick<Team, "id" | "slug">,
): Promise<string> {
  return hostOrigin(env.PUBLIC_URL, await primaryHost(db, env, team));
}
