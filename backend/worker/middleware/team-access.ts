import type { MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";

import type { TeamRole } from "../../db/schema";
import { forbidden } from "../lib/forbidden";
import { notFound } from "../lib/not-found";
import { hasRole } from "../services/roles";
import { getMembership } from "../services/teams";
import type { AppEnv } from "../types";

/**
 * Requires the signed-in user to belong to :teamId with at least `min` role.
 * Non-members get 404 so team ids can't be probed. Sets c.var.team and c.var.role.
 */
export function teamAccess(min: TeamRole = "member"): MiddlewareHandler<AppEnv> {
  return createMiddleware<AppEnv>(async (c, next) => {
    const membership = await getMembership(c.var.db, c.req.param("teamId") ?? "", c.var.user.id);
    if (!membership) throw notFound("Team");
    if (!hasRole(membership.role, min)) throw forbidden(`Only team ${min}s can do this`);
    c.set("team", membership.team);
    c.set("role", membership.role);
    await next();
  });
}
