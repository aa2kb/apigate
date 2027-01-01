import type { RouteHandler } from "@hono/zod-openapi";
import type { Context } from "hono";

import { tokenStub } from "../gateway/integration-token";
import { hostOrigin } from "../lib/urls";
import { listProviders as allProviders } from "../providers/registry";
import type * as routes from "../routes";
import * as analytics from "../services/analytics";
import { recordAudit } from "../services/audit";
import { listGateways } from "../services/gateways";
import * as svc from "../services/integrations";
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
  const rows = await svc.listIntegrations(c.var.db, c.var.team.id);
  const origin = await routerOrigins(c);
  return c.json(
    rows.map((r) =>
      svc.toIntegrationDto(r.integration, r.connection, c.env.PUBLIC_URL, origin(r.integration.id)),
    ),
    200,
  );
};

export const createIntegration: RouteHandler<typeof routes.createIntegration, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const input = c.req.valid("json");
  const integration = await svc.createIntegration(db, {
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
  const row = await svc.getIntegration(db, team.id, integration.id);
  return c.json(
    svc.toIntegrationDto(
      row.integration,
      row.connection,
      c.env.PUBLIC_URL,
      (await routerOrigins(c))(row.integration.id),
    ),
    201,
  );
};

export const getIntegration: RouteHandler<typeof routes.getIntegration, AppEnv> = async (c) => {
  const { integrationId } = c.req.valid("param");
  const row = await svc.getIntegration(c.var.db, c.var.team.id, integrationId);
  return c.json(
    svc.toIntegrationDto(
      row.integration,
      row.connection,
      c.env.PUBLIC_URL,
      (await routerOrigins(c))(row.integration.id),
    ),
    200,
  );
};

export const integrationAnalytics: RouteHandler<
  typeof routes.integrationAnalytics,
  AppEnv
> = async (c) => {
  const { integrationId } = c.req.valid("param");
  const { range } = c.req.valid("query");
  await svc.getIntegration(c.var.db, c.var.team.id, integrationId);
  return c.json(
    await analytics.trafficAnalytics(c.env, { teamId: c.var.team.id, integrationId }, range),
    200,
  );
};

export const updateIntegration: RouteHandler<typeof routes.updateIntegration, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const { integrationId } = c.req.valid("param");
  const patch = c.req.valid("json");
  const current = await svc.getIntegration(db, team.id, integrationId);
  await svc.updateIntegration(db, current.integration, patch);
  if (patch.rateLimitPerMinute !== undefined) await tokenStub(c.env, `rl:${integrationId}`).reset();
  await recordAudit(db, {
    teamId: team.id,
    actorUserId: user.id,
    action: "integration.updated",
    integrationId,
    targetId: integrationId,
    metadata: {
      changed: Object.keys(patch),
      ...(patch.transform && { rules: svc.ruleCounts(patch.transform) }),
    },
  });
  const row = await svc.getIntegration(db, team.id, integrationId);
  return c.json(
    svc.toIntegrationDto(
      row.integration,
      row.connection,
      c.env.PUBLIC_URL,
      (await routerOrigins(c))(row.integration.id),
    ),
    200,
  );
};

export const previewTransform: RouteHandler<typeof routes.previewTransform, AppEnv> = async (c) => {
  const { integrationId } = c.req.valid("param");
  const input = c.req.valid("json");
  const { integration, connection } = await svc.getIntegration(
    c.var.db,
    c.var.team.id,
    integrationId,
  );
  return c.json(preview.previewTransform(input, integration.transform, connection), 200);
};

export const deleteIntegration: RouteHandler<typeof routes.deleteIntegration, AppEnv> = async (
  c,
) => {
  const { db, user, team } = c.var;
  const { integrationId } = c.req.valid("param");
  const { integration } = await svc.getIntegration(db, team.id, integrationId);
  await svc.deleteIntegration(db, integrationId);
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
