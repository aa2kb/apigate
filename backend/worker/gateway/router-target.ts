import type { Context } from "hono";

import type { AppEnv } from "../types";

/** Team, endpoint and router prefix: from an alias path or the host on team domains, else from the path. */
export function routerTarget(c: Context<AppEnv>): {
  teamId: string;
  integrationId: string;
  prefix: string;
} {
  const alias = c.var.alias;
  if (alias && c.var.hostTeamId) {
    return { teamId: c.var.hostTeamId, integrationId: alias.integrationId, prefix: alias.prefix };
  }
  const integrationId = c.req.param("integrationId") ?? "";
  const hostTeamId = c.var.hostTeamId;
  if (hostTeamId) {
    return { teamId: hostTeamId, integrationId, prefix: `/${integrationId}/api/router` };
  }
  const teamId = c.req.param("teamId") ?? "";
  return { teamId, integrationId, prefix: `/${teamId}/${integrationId}/api/router` };
}
