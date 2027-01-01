import type { Context } from "hono";

import * as service from "../../services/gateways";
import type { AppEnv } from "../../types";

/** Read all gateways for this team, or only the gateway just saved. */
export const readGateways = async (
  c: Context<AppEnv>,
  id?: string,
): ReturnType<typeof service.listGateways> =>
  service.listGateways(c.var.db, c.var.team.id, { base: c.env.GATEWAY_BASE_DOMAIN, id });
