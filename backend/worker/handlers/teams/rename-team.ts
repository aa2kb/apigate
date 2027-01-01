import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/teams";
import { recordAudit } from "../../services/audit";
import * as teams from "../../services/teams";
import type { AppEnv } from "../../types";
import { teamDto } from "../dto";

/** Rename a team and record the previous and new names. */
export const renameTeam: RouteHandler<typeof routes.renameTeam, AppEnv> = async (c) => {
  const { db, user, team, role } = c.var;
  const renamed = await teams.renameTeam(db, team.id, c.req.valid("json").name);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "team.renamed",
    targetId: team.id,
    metadata: { from: team.name, to: renamed.name },
  });
  return c.json(teamDto(renamed, role), 200);
};
