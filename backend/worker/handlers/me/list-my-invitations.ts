import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/account";
import * as invitations from "../../services/invitations";
import type { AppEnv } from "../../types";
import { invitationDto } from "../dto";

/** List pending invitations for the current email address. */
export const listMyInvitations: RouteHandler<typeof routes.listMyInvitations, AppEnv> = async (
  c,
) => {
  const invites = await invitations.listInvitationsForEmail(c.var.db, c.var.user.email);
  return c.json(
    invites.map((invite) => invitationDto(invite)),
    200,
  );
};
