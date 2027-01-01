import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../api/teams";
import { recordAudit } from "../services/audit";
import { getBrand, logoKey } from "../services/branding";
import { saasClient } from "../services/cloudflare-saas";
import { listDomains, removeTeamDomains } from "../services/team-domains";
import * as teams from "../services/teams";
import type { AppEnv } from "../types";
import { membershipDto, teamDto } from "./dto";

export const listTeams: RouteHandler<typeof routes.listTeams, AppEnv> = async (c) =>
  c.json((await teams.listMemberships(c.var.db, c.var.user.id)).map(membershipDto), 200);

export const createTeam: RouteHandler<typeof routes.createTeam, AppEnv> = async (c) => {
  const { db, user } = c.var;
  const team = await teams.createTeam(db, user, c.req.valid("json").name);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "team.created",
    targetId: team.id,
  });
  return c.json(teamDto(team, "owner"), 201);
};

export const getTeam: RouteHandler<typeof routes.getTeam, AppEnv> = async (c) =>
  c.json(teamDto(c.var.team, c.var.role), 200);

export const renameTeam: RouteHandler<typeof routes.renameTeam, AppEnv> = async (c) => {
  const { db, user, team, role } = c.var;
  const renamed = await teams.renameTeam(db, team.id, c.req.valid("json").name);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "team.renamed",
    targetId: team.id,
    metadata: { from: team.name, to: renamed.name },
  });
  return c.json(teamDto(renamed, role), 200);
};

export const deleteTeam: RouteHandler<typeof routes.deleteTeam, AppEnv> = async (c) => {
  // Custom domains are released in Cloudflare first; the rows cascade with the team.
  const [domains, brand] = await Promise.all([
    listDomains(c.var.db, c.var.team.id),
    getBrand(c.var.db, c.var.team.id),
  ]);
  if (domains.length > 0) await removeTeamDomains(c.var.db, saasClient(c.env), c.var.team.id);
  await teams.deleteTeam(c.var.db, c.var.team.id);
  if (brand?.logoFile) c.executionCtx.waitUntil(c.env.AVATARS.delete(logoKey(brand.logoFile)));
  return c.json({ ok: true as const }, 200);
};
