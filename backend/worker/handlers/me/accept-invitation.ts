import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/account";
import { requirePresent } from "../../lib/require-present";
import { recordAudit } from "../../services/audit";
import * as invitations from "../../services/invitations";
import { getMembership } from "../../services/teams";
import type { AppEnv } from "../../types";
import { membershipDto } from "../dto";

/** Accept an invitation, record the join and return the new membership. */
export const acceptInvitation: RouteHandler<typeof routes.acceptInvitation, AppEnv> = async (c) => {
  const { db, user } = c.var;
  const inv = await invitations.acceptInvitation(db, c.req.valid("param").invitationId, user);
  await recordAudit(db, {
    teamId: inv.teamId,
    actorUserId: user.id,
    action: "member.joined",
    targetId: user.id,
    metadata: { role: inv.role },
  });
  const membership = requirePresent(await getMembership(db, inv.teamId, user.id), "membership");
  return c.json(membershipDto(membership), 200);
};
