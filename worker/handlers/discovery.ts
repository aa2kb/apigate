import type { Context } from "hono";
import type { RouteHandler } from "@hono/zod-openapi";
import type * as routes from "../routes";
import { recordAudit } from "../services/audit";
import { load, observe, update, type Edit } from "../services/discovery";
import type { AppEnv } from "../types";

export const listDiscovery: RouteHandler<typeof routes.listDiscovery, AppEnv> = async (c) => {
  const { db, team } = c.var;
  return c.json(await observe(db, c.env, await load(db, team.id), c.req.valid("query")), 200);
};

async function edit(c: Context<AppEnv>, input: Edit) {
  const { db, team, user } = c.var;
  await update(db, c.env, team.id, input);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    integrationId: "integrationId" in input ? input.integrationId : null,
    action: "enabled" in input ? "discovery.settings" : "prefix" in input ? "discovery.created" : "discovery.assigned",
    metadata: "enabled" in input ? { enabled: input.enabled } : "prefix" in input ? { name: input.name } : { count: input.routeIds.length },
  });
  return c.json({ ok: true as const }, 200);
}
export const setDiscovery: RouteHandler<typeof routes.setDiscovery, AppEnv> = (c) => edit(c, c.req.valid("json"));
export const createFamily: RouteHandler<typeof routes.createFamily, AppEnv> = (c) => edit(c, c.req.valid("json"));
export const assignApis: RouteHandler<typeof routes.assignApis, AppEnv> = (c) => edit(c, c.req.valid("json"));
