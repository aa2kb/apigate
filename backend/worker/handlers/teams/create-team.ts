import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/teams";
import { recordAudit } from "../../services/audit";
import * as teams from "../../services/teams";
import type { AppEnv } from "../../types";
import { teamDto } from "../dto";

/** Create a team with its owner and record the creation. */
export const createTeam: RouteHandler<typeof routes.createTeam, AppEnv> = async (c) => {
  const { db, user } = c.var;
  const team = await teams.createTeam(db, user, { name: c.req.valid("json").name });
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "team.created",
    targetId: team.id,
  });
  return c.json(teamDto(team, "owner"), 201);
};
