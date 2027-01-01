import type { RouteHandler } from "@hono/zod-openapi";
import type { Context, TypedResponse } from "hono";

import type * as routes from "../api/discovery";
import { recordAudit } from "../services/audit";
import { observeApis } from "../services/discovery";
import type { Edit } from "../services/discovery/change-decisions";
import { getGroupingSettings } from "../services/discovery/get-grouping-settings";
import { listGroupPage } from "../services/discovery/list-group-page";
import { loadDecisions } from "../services/discovery/load-decisions";
import { updateDiscovery } from "../services/discovery/update-discovery";
import type { AppEnv } from "../types";

export const discoverySettings: RouteHandler<typeof routes.discoverySettings, AppEnv> = async (c) =>
  c.json(await getGroupingSettings(c.var.db, c.var.team.id), 200);

export const discoveryGroups: RouteHandler<typeof routes.discoveryGroups, AppEnv> = async (c) =>
  c.json(
    await listGroupPage({ db: c.var.db, env: c.env }, c.var.team.id, c.req.valid("query")),
    200,
  );

export const listDiscovery: RouteHandler<typeof routes.listDiscovery, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const snapshot = await loadDecisions(db, team.id);
  return c.json(await observeApis({ db, env: c.env }, snapshot, c.req.valid("query")), 200);
};

async function edit(
  c: Context<AppEnv>,
  input: Edit,
): Promise<Response & TypedResponse<{ ok: true }, 200, "json">> {
  const { db, team, user } = c.var;
  await updateDiscovery({ db, env: c.env }, team.id, input);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    integrationId: "integrationId" in input ? input.integrationId : null,
    action:
      "enabled" in input
        ? "discovery.settings"
        : "prefix" in input
          ? "discovery.created"
          : "discovery.assigned",
    metadata:
      "enabled" in input
        ? { enabled: input.enabled }
        : "prefix" in input
          ? { name: input.name }
          : { count: input.routeIds.length },
  });
  return c.json({ ok: true as const }, 200);
}
export const setDiscovery: RouteHandler<typeof routes.setDiscovery, AppEnv> = (c) =>
  edit(c, c.req.valid("json"));
export const createFamily: RouteHandler<typeof routes.createFamily, AppEnv> = (c) =>
  edit(c, c.req.valid("json"));
export const assignApis: RouteHandler<typeof routes.assignApis, AppEnv> = (c) =>
  edit(c, c.req.valid("json"));
