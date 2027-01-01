import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/teams";
import { getBrand, logoKey } from "../../services/branding";
import { saasClient } from "../../services/cloudflare-saas";
import { listDomains, removeTeamDomains } from "../../services/team-domains";
import * as teams from "../../services/teams";
import type { AppEnv } from "../../types";

/** Release custom domains before deleting the team and scheduling logo removal. */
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
