import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/members";
import * as invitations from "../../services/invitations";
import type { AppEnv } from "../../types";
import { invitationDto } from "../dto";

/** List invitations for the current team. */
export const listTeamInvitations: RouteHandler<typeof routes.listTeamInvitations, AppEnv> = async (
  c,
) => {
  const rows = await invitations.listTeamInvitations(c.var.db, c.var.team.id);
  return c.json(
    rows.map((invite) => invitationDto(invite)),
    200,
  );
};
