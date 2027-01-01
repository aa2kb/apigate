import type { RouteHandler } from "@hono/zod-openapi";
import type { Context } from "hono";

import type * as routes from "../api/integrations";
import { tokenStub } from "../gateway/token-stub";
import { hostOrigin } from "../lib/host-origin";
import { listProviders as allProviders } from "../providers/list-providers";
import { getTraffic } from "../services/analytics/get-traffic";
import { recordAudit } from "../services/audit";
import { listGateways } from "../services/gateways";
import { listIntegrations as readIntegrations } from "../services/integrations";
import { createIntegration as saveNewIntegration } from "../services/integrations/create-integration";
import { deleteIntegration as removeIntegration } from "../services/integrations/delete-integration";
import { getIntegration as findIntegration } from "../services/integrations/get-integration";
import { toIntegrationDto } from "../services/integrations/integration-dto";
import { ruleCounts } from "../services/integrations/rule-counts";
import { updateIntegration as patchIntegration } from "../services/integrations/update-integration";
import * as preview from "../services/transform-preview";
import type { AppEnv } from "../types";

/** Prefer the original host while attached, otherwise use the oldest remaining assignment.
 * Keep the legacy URL field for detached records, which the router will refuse. */
async function routerOrigins(c: Context<AppEnv>) {
  const gateways = await listGateways(c.var.db, c.var.team.id, c.env.GATEWAY_BASE_DOMAIN);
  const primary = gateways.find((g) => g.isDefault)!;
  const hosts = new Map<string, string>();
  for (const g of gateways) {
    for (const id of g.endpointIds) if (g.isDefault || !hosts.has(id)) hosts.set(id, g.primaryHost);
  }
  return (id: string) => hostOrigin(c.env.PUBLIC_URL, hosts.get(id) ?? primary.primaryHost);
}

export const listProviders: RouteHandler<typeof routes.listProviders, AppEnv> = async (c) =>
  c.json(
    allProviders().map((p) => ({ id: p.id, label: p.label, fields: p.fields })),
    200,
  );

export const listIntegrations: RouteHandler<typeof routes.listIntegrations, AppEnv> = async (c) => {
  const rows = await readIntegrations(c.var.db, c.var.team.id);
  const origin = await routerOrigins(c);
  return c.json(
    rows.map((r) =>
      toIntegrationDto(r, {
        publicUrl: c.env.PUBLIC_URL,
        gatewayOrigin: origin(r.integration.id),
      }),
    ),
    200,
  );
};

export const createIntegration: RouteHandler<typeof routes.createIntegration, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const input = c.req.valid("json");
  const integration = await saveNewIntegration(db, {
    ...input,
    teamId: team.id,
    createdBy: user.id,
  });
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "integration.created",
    integrationId: integration.id,
    targetId: integration.id,
    metadata: { name: integration.name, connectionId: integration.connectionId },
  });
  const row = await findIntegration(db, team.id, integration.id);
  return c.json(
    toIntegrationDto(row, {
      publicUrl: c.env.PUBLIC_URL,
      gatewayOrigin: (await routerOrigins(c))(row.integration.id),
    }),
    201,
  );
};

export const getIntegration: RouteHandler<typeof routes.getIntegration, AppEnv> = async (c) => {
  const { integrationId } = c.req.valid("param");
  const row = await findIntegration(c.var.db, c.var.team.id, integrationId);
  return c.json(
    toIntegrationDto(row, {
      publicUrl: c.env.PUBLIC_URL,
      gatewayOrigin: (await routerOrigins(c))(row.integration.id),
    }),
    200,
  );
};

export const integrationAnalytics: RouteHandler<
  typeof routes.integrationAnalytics,
  AppEnv
> = async (c) => {
  const { integrationId } = c.req.valid("param");
  const { range } = c.req.valid("query");
  await findIntegration(c.var.db, c.var.team.id, integrationId);
  return c.json(await getTraffic(c.env, { teamId: c.var.team.id, integrationId }, { range }), 200);
};

export const updateIntegration: RouteHandler<typeof routes.updateIntegration, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const { integrationId } = c.req.valid("param");
  const patch = c.req.valid("json");
  const current = await findIntegration(db, team.id, integrationId);
  await patchIntegration(db, current.integration, patch);
  if (patch.rateLimitPerMinute !== undefined) await tokenStub(c.env, `rl:${integrationId}`).reset();
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "integration.updated",
    integrationId,
    targetId: integrationId,
    metadata: {
      changed: Object.keys(patch),
      ...(patch.transform && { rules: ruleCounts(patch.transform) }),
    },
  });
  const row = await findIntegration(db, team.id, integrationId);
  return c.json(
    toIntegrationDto(row, {
      publicUrl: c.env.PUBLIC_URL,
      gatewayOrigin: (await routerOrigins(c))(row.integration.id),
    }),
    200,
  );
};

export const previewTransform: RouteHandler<typeof routes.previewTransform, AppEnv> = async (c) => {
  const { integrationId } = c.req.valid("param");
  const input = c.req.valid("json");
  const { integration, connection } = await findIntegration(c.var.db, c.var.team.id, integrationId);
  return c.json(preview.previewTransform(input, integration.transform, connection), 200);
};

export const deleteIntegration: RouteHandler<typeof routes.deleteIntegration, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const { integrationId } = c.req.valid("param");
  const { integration } = await findIntegration(db, team.id, integrationId);
  await removeIntegration(db, integrationId);
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "integration.deleted",
    integrationId,
    targetId: integrationId,
    metadata: { name: integration.name },
  });
  return c.json({ ok: true as const }, 200);
};
