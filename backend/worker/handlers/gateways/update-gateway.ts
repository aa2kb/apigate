import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/gateways";
import * as service from "../../services/gateways";
import type { AppEnv } from "../../types";
import { auditGateway } from "./audit-gateway";
import { readGateways } from "./read-gateways";

/** Change a gateway and record its new assignments. */
export const updateGateway: RouteHandler<typeof routes.updateGateway, AppEnv> = async (c) => {
  const input = c.req.valid("json");
  const id = await service.saveGateway(c.var.db, c.var.team.id, {
    input,
    actor: c.var.user.id,
    existing: c.req.valid("param").gatewayId,
  });
  await auditGateway(c, { action: "gateway.updated", targetId: id, metadata: input });
  const [gateway] = await readGateways(c, id);
  return c.json(gateway, 200);
};
