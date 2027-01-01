import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/analytics";
import { getNetworkMap } from "../../services/network-map";
import type { AppEnv } from "../../types";

/** Return the network for the team and selected time range. */
export const networkMap: RouteHandler<typeof routes.networkMap, AppEnv> = async (c) => {
  const { range } = c.req.valid("query");
  return c.json(await getNetworkMap({ db: c.var.db, env: c.env }, c.var.team, range), 200);
};
