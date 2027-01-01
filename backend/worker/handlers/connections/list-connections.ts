import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/connections";
import { listConnections as readConnections } from "../../services/connections";
import { toConnectionDto } from "../../services/connections/connection-dto";
import type { AppEnv } from "../../types";

/** List connection summaries for the active team. */
export const listConnections: RouteHandler<typeof routes.listConnections, AppEnv> = async (c) => {
  const rows = await readConnections(c.var.db, c.var.team.id);
  return c.json(
    rows.map((row) => toConnectionDto(row, c.env.PUBLIC_URL)),
    200,
  );
};
