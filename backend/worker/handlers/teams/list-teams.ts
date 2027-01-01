import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/teams";
import * as teams from "../../services/teams";
import type { AppEnv } from "../../types";
import { membershipDto } from "../dto";

/** List the current user’s team memberships. */
export const listTeams: RouteHandler<typeof routes.listTeams, AppEnv> = async (c) => {
  const rows = await teams.listMemberships(c.var.db, c.var.user.id);
  return c.json(
    rows.map((row) => membershipDto(row)),
    200,
  );
};
