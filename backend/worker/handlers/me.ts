import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../api/account";
import { readOnly } from "../read-only";
import * as apiTokens from "../services/api-tokens";
import { recordAudit } from "../services/audit";
import * as invitations from "../services/invitations";
import { ensurePersonalTeam, getMembership, listMemberships } from "../services/teams";
import type { AppEnv } from "../types";
import { writePaused } from "../write-paused";
import { invitationDto, membershipDto, teamDto, userDto } from "./dto";

export const getMe: RouteHandler<typeof routes.getMe, AppEnv> = async (c) => {
  const { db, user } = c.var;
  const [teams, invites] = await Promise.all([
    listMemberships(db, user.id),
    invitations.listInvitationsForEmail(db, user.email),
  ]);
  return c.json(
    {
      user: userDto(user),
      teams: teams.map(membershipDto),
      invitations: invites.map(invitationDto),
    },
    200,
  );
};

/** First login: show invitations if there are any; otherwise make sure the personal team exists. */
export const onboarding: RouteHandler<typeof routes.onboarding, AppEnv> = async (c) => {
  const { db, user } = c.var;
  const [teams, invites] = await Promise.all([
    listMemberships(db, user.id),
    invitations.listInvitationsForEmail(db, user.email),
  ]);
  if (teams.length > 0 || invites.length > 0) {
    return c.json(
      {
        teams: teams.map(membershipDto),
        invitations: invites.map(invitationDto),
        createdTeam: null,
      },
      200,
    );
  }
  if (readOnly(c.env)) return writePaused(c);
  const { team, created } = await ensurePersonalTeam(db, user);
  // Only the request that created it records it (the app may call onboarding twice at once).
  if (created) {
    await recordAudit(db, {
      teamId: team.id,
      actorUserId: user.id,
      action: "team.created",
      targetId: team.id,
      metadata: { personal: true },
    });
  }
  const dto = teamDto(team, "owner");
  return c.json({ teams: [dto], invitations: [], createdTeam: dto }, 200);
};

export const listMyInvitations: RouteHandler<typeof routes.listMyInvitations, AppEnv> = async (
  c,
) => {
  const invites = await invitations.listInvitationsForEmail(c.var.db, c.var.user.email);
  return c.json(invites.map(invitationDto), 200);
};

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
  const membership = (await getMembership(db, inv.teamId, user.id))!;
  return c.json(membershipDto(membership), 200);
};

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

export const listApiTokens: RouteHandler<typeof routes.listApiTokens, AppEnv> = async (c) =>
  c.json((await apiTokens.listApiTokens(c.var.db, c.var.user.id)).map(apiTokens.toTokenDto), 200);

export const createApiToken: RouteHandler<typeof routes.createApiToken, AppEnv> = async (c) => {
  const { name, expiresAt } = c.req.valid("json");
  const { token, record } = await apiTokens.createApiToken(c.var.db, {
    userId: c.var.user.id,
    name,
    expiresAt,
  });
  return c.json({ token, record: apiTokens.toTokenDto(record) }, 201);
};

export const deleteApiToken: RouteHandler<typeof routes.deleteApiToken, AppEnv> = async (c) => {
  await apiTokens.deleteApiToken(c.var.db, c.var.user.id, c.req.valid("param").tokenId);
  return c.json({ ok: true as const }, 200);
};
