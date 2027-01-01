import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/teams";
import type { AppEnv } from "../../types";
import { teamDto } from "../dto";

/** Return the team together with the caller’s role. */
export const getTeam: RouteHandler<typeof routes.getTeam, AppEnv> = (c) =>
  c.json(teamDto(c.var.team, c.var.role), 200);
