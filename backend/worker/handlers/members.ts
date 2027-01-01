import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../api/members";
import { sendEmailLater } from "../email/send";
import { invitationEmail } from "../email/templates";
import { badRequest } from "../lib/bad-request";
import { isEmailAllowed } from "../lib/email-policy";
import { forbidden } from "../lib/forbidden";
import { requirePresent } from "../lib/require-present";
import { toEmailPolicy } from "../lib/to-email-policy";
import { appOrigin } from "../lib/urls";
import { recordAudit } from "../services/audit";
import { brandedLink, getBrand, theme } from "../services/branding";
import * as invitations from "../services/invitations";
import * as members from "../services/members";
import { hasRole } from "../services/roles";
import { displayName } from "../services/users";
import type { AppEnv } from "../types";
import { invitationDto } from "./dto";

export const listMembers: RouteHandler<typeof routes.listMembers, AppEnv> = async (c) =>
  c.json(await members.listMembers(c.var.db, c.var.team.id), 200);

export const changeMemberRole: RouteHandler<typeof routes.changeMemberRole, AppEnv> = async (c) => {
  const { db, user, team } = c.var;
  const { userId } = c.req.valid("param");
  const { role } = c.req.valid("json");
  await members.setMemberRole(db, team.id, userId, role);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "member.role_changed",
    targetId: userId,
    metadata: { role },
  });
  return c.json({ ok: true as const }, 200);
};

/** Admins remove members; only owners remove owners; anyone can leave. */
export const removeMember: RouteHandler<typeof routes.removeMember, AppEnv> = async (c) => {
  const { db, user, team, role } = c.var;
  const { userId } = c.req.valid("param");
  const self = userId === user.id;
  if (!self && !hasRole(role, "admin")) throw forbidden("Only team admins can remove members");
  const targetRole = (await members.listMembers(db, team.id)).find(
    (m) => m.userId === userId,
  )?.role;
  if (!self && targetRole === "owner" && role !== "owner") {
    throw forbidden("Only owners can remove an owner");
  }
  await members.removeMember(db, team.id, userId, { byAdmin: !self && role !== "owner" });
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: self ? "member.left" : "member.removed",
    targetId: userId,
  });
  return c.json({ ok: true as const }, 200);
};

export const listTeamInvitations: RouteHandler<typeof routes.listTeamInvitations, AppEnv> = async (
  c,
) =>
  c.json((await invitations.listTeamInvitations(c.var.db, c.var.team.id)).map(invitationDto), 200);

/** Invites an email and sends the invitation email (in the background). */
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
  const [view] = (await invitations.listTeamInvitations(db, team.id)).filter(
    (i) => i.id === invitation.id,
  );
  return c.json(invitationDto(requirePresent(view, "invitation")), 201);
};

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
