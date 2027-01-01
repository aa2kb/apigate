import type { Context } from "hono";

import { getGateway } from "../../services/gateways";
import type { AppEnv } from "../../types";

/** Resolve the requested gateway within this team or use the default. */
export const currentGateway = async (c: Context<AppEnv>): ReturnType<typeof getGateway> =>
  getGateway(c.var.db, c.var.team.id, c.req.query("gatewayId"));
