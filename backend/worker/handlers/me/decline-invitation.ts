import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/account";
import { recordAudit } from "../../services/audit";
import * as invitations from "../../services/invitations";
import type { AppEnv } from "../../types";

/** Decline an invitation and record the decision in team activity. */
export const declineInvitation: RouteHandler<typeof routes.declineInvitation, AppEnv> = async (
  c,
) => {
  const { db, user } = c.var;
  const inv = await invitations.declineInvitation(db, c.req.valid("param").invitationId, user);
  await recordAudit(db, {
    teamId: inv.teamId,
    actorUserId: user.id,
    action: "member.invitation_declined",
    targetId: inv.id,
    metadata: { email: inv.email },
  });
  return c.json({ ok: true as const }, 200);
};
