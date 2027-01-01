import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/account";
import { readOnly } from "../../read-only";
import { recordAudit } from "../../services/audit";
import * as invitations from "../../services/invitations";
import { ensurePersonalTeam, listMemberships } from "../../services/teams";
import type { AppEnv } from "../../types";
import { writePaused } from "../../write-paused";
import { invitationDto, membershipDto, teamDto } from "../dto";

/** Show existing teams and invitations before creating a personal team on first login. */
export const onboarding: RouteHandler<typeof routes.onboarding, AppEnv> = async (c) => {
  const { db, user } = c.var;
  const [teams, invites] = await Promise.all([
    listMemberships(db, user.id),
    invitations.listInvitationsForEmail(db, user.email),
  ]);
  if (teams.length > 0 || invites.length > 0) {
    return c.json(
      {
        teams: teams.map((membership) => membershipDto(membership)),
        invitations: invites.map((invite) => invitationDto(invite)),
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
