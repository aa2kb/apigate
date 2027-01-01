import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/gateways";
import { network } from "../../services/gateway-network";
import type { AppEnv } from "../../types";

/** Read the network with optional gateway scope. */
export const gatewayNetwork: RouteHandler<typeof routes.gatewayNetwork, AppEnv> = async (c) =>
  c.json(
    await network(c.var.db, c.var.team.id, {
      base: c.env.GATEWAY_BASE_DOMAIN,
      id: c.req.valid("query").gatewayId,
    }),
    200,
  );
