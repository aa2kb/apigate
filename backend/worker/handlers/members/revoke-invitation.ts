import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/members";
import { recordAudit } from "../../services/audit";
import * as invitations from "../../services/invitations";
import type { AppEnv } from "../../types";

/** Revoke a team invitation and audit the change. */
export const revokeInvitation: RouteHandler<typeof routes.revokeInvitation, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const invitation = await invitations.revokeInvitation(
    db,
    team.id,
    c.req.valid("param").invitationId,
  );
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "member.invitation_revoked",
    targetId: invitation.id,
  });
  return c.json({ ok: true as const }, 200);
};
