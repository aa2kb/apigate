import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/members";
import { sendEmailLater } from "../../email/send";
import { invitationEmail } from "../../email/templates";
import { badRequest } from "../../lib/bad-request";
import { isEmailAllowed } from "../../lib/email-policy";
import { requirePresent } from "../../lib/require-present";
import { toEmailPolicy } from "../../lib/to-email-policy";
import { appOrigin } from "../../lib/urls";
import { recordAudit } from "../../services/audit";
import { brandedLink, getBrand, theme } from "../../services/branding";
import * as invitations from "../../services/invitations";
import { displayName } from "../../services/users";
import type { AppEnv } from "../../types";
import { invitationDto } from "../dto";

/** Check the email policy, invite a member and send branded mail in the background. */
export const inviteMember: RouteHandler<typeof routes.inviteMember, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { email, role } = c.req.valid("json");
  if (!isEmailAllowed(email, toEmailPolicy(c.env))) {
    throw badRequest("This email can't sign in to the gateway");
  }
  const brand = await getBrand(db, team.id);
  const invitation = await invitations.createInvitation(db, {
    teamId: team.id,
    email,
    role,
    invitedBy: user.id,
  });
  sendEmailLater(
    c.env,
    (p) => c.executionCtx.waitUntil(p),
    invitationEmail({
      to: invitation.email,
      teamName: team.name,
      inviterName: displayName(user),
      role,
      signInUrl: brandedLink(
        `${appOrigin(c.env)}/sign-in?email=${encodeURIComponent(invitation.email)}`,
        brand?.publicId,
      ),
      branding: theme(brand),
    }),
  );
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "member.invited",
    targetId: invitation.id,
    metadata: { email: invitation.email, role },
  });
  const rows = await invitations.listTeamInvitations(db, team.id);
  const view = rows.find((i) => i.id === invitation.id);
  return c.json(invitationDto(requirePresent(view, "invitation")), 201);
};
