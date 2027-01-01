import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/account";
import * as invitations from "../../services/invitations";
import { listMemberships } from "../../services/teams";
import type { AppEnv } from "../../types";
import { invitationDto, membershipDto, userDto } from "../dto";

/** Read the current profile, team memberships and pending invitations. */
export const getMe: RouteHandler<typeof routes.getMe, AppEnv> = async (c) => {
  const { db, user } = c.var;
  const [teams, invites] = await Promise.all([
    listMemberships(db, user.id),
    invitations.listInvitationsForEmail(db, user.email),
  ]);
  return c.json(
    {
      user: userDto(user),
      teams: teams.map((membership) => membershipDto(membership)),
      invitations: invites.map((invite) => invitationDto(invite)),
    },
    200,
  );
};
