import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/discovery";
import { listGroupPage } from "../../services/discovery/list-group-page";
import type { AppEnv } from "../../types";

/** Read one page of discovered groups. */
export const discoveryGroups: RouteHandler<typeof routes.discoveryGroups, AppEnv> = async (c) =>
  c.json(
    await listGroupPage({ db: c.var.db, env: c.env }, c.var.team.id, c.req.valid("query")),
    200,
  );
