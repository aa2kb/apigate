import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/discovery";
import { observeApis } from "../../services/discovery";
import { loadDecisions } from "../../services/discovery/load-decisions";
import type { AppEnv } from "../../types";

/** Combine saved discovery decisions with observed API traffic. */
export const listDiscovery: RouteHandler<typeof routes.listDiscovery, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const snapshot = await loadDecisions(db, team.id);
  return c.json(await observeApis({ db, env: c.env }, snapshot, c.req.valid("query")), 200);
};
