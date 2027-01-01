import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/gateways";
import * as service from "../../services/gateways";
import type { AppEnv } from "../../types";
import { auditGateway } from "./audit-gateway";

/** Replace the gateways accepting one key and audit the assignment. */
export const assignKey: RouteHandler<typeof routes.assignKey, AppEnv> = async (c) => {
  const input = c.req.valid("json");
  const id = c.req.valid("param").keyId;
  await service.assign(c.var.db, c.var.team.id, { type: "key", id, ids: input.gatewayIds });
  await auditGateway(c, { action: "gateway.key_assigned", targetId: id, metadata: input });
  return c.json({ ok: true as const }, 200);
};
