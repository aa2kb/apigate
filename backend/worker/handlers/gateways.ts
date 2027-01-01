import type { RouteHandler } from "@hono/zod-openapi";
import type { Context } from "hono";

import type * as routes from "../api/gateways";
import { recordAudit } from "../services/audit";
import { network } from "../services/gateway-network";
import * as service from "../services/gateways";
import type { AppEnv } from "../types";

const audit = (
  c: Context<AppEnv>,
  action: string,
  targetId: string,
  metadata: Record<string, unknown>,
): Promise<void> =>
  recordAudit(c.var.db, {
    teamId: c.var.team.id,
    actorUserId: c.var.user.id,
    action,
    targetId,
    metadata,
  });

const list = (c: Context<AppEnv>, id?: string) =>
  service.listGateways(c.var.db, c.var.team.id, c.env.GATEWAY_BASE_DOMAIN, id);

export const listGateways: RouteHandler<typeof routes.listGateways, AppEnv> = async (c) =>
  c.json(await list(c), 200);

export const gatewayNetwork: RouteHandler<typeof routes.gatewayNetwork, AppEnv> = async (c) =>
  c.json(
    await network(c.var.db, c.var.team.id, {
      base: c.env.GATEWAY_BASE_DOMAIN,
      id: c.req.valid("query").gatewayId,
    }),
    200,
  );

export const createGateway: RouteHandler<typeof routes.createGateway, AppEnv> = async (c) => {
  const input = c.req.valid("json");
  const id = await service.saveGateway(c.var.db, c.var.team.id, input, c.var.user.id);
  await audit(c, "gateway.created", id, input);
  return c.json((await list(c, id))[0], 201);
};

export const updateGateway: RouteHandler<typeof routes.updateGateway, AppEnv> = async (c) => {
  const input = c.req.valid("json");
  const id = await service.saveGateway(
    c.var.db,
    c.var.team.id,
    input,
    c.var.user.id,
    c.req.valid("param").gatewayId,
  );
  await audit(c, "gateway.updated", id, input);
  return c.json((await list(c, id))[0], 200);
};

export const assignEndpoint: RouteHandler<typeof routes.assignEndpoint, AppEnv> = async (c) => {
  const input = c.req.valid("json");
  const id = c.req.valid("param").integrationId;
  await service.assign(c.var.db, c.var.team.id, "endpoint", id, input.gatewayIds);
  await audit(c, "gateway.endpoint_assigned", id, input);
  return c.json({ ok: true as const }, 200);
};

export const assignKey: RouteHandler<typeof routes.assignKey, AppEnv> = async (c) => {
  const input = c.req.valid("json");
  const id = c.req.valid("param").keyId;
  await service.assign(c.var.db, c.var.team.id, "key", id, input.gatewayIds);
  await audit(c, "gateway.key_assigned", id, input);
  return c.json({ ok: true as const }, 200);
};
