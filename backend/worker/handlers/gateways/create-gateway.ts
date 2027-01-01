import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/gateways";
import * as service from "../../services/gateways";
import type { AppEnv } from "../../types";
import { auditGateway } from "./audit-gateway";
import { readGateways } from "./read-gateways";

/** Create and audit a gateway before returning its assigned resources. */
export const createGateway: RouteHandler<typeof routes.createGateway, AppEnv> = async (c) => {
  const input = c.req.valid("json");
  const id = await service.saveGateway(c.var.db, c.var.team.id, { input, actor: c.var.user.id });
  await auditGateway(c, { action: "gateway.created", targetId: id, metadata: input });
  const [gateway] = await readGateways(c, id);
  return c.json(gateway, 201);
};
