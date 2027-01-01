import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/discovery";
import { getGroupingSettings } from "../../services/discovery/get-grouping-settings";
import type { AppEnv } from "../../types";

/** Read route grouping settings for the team. */
export const discoverySettings: RouteHandler<typeof routes.discoverySettings, AppEnv> = async (c) =>
  c.json(await getGroupingSettings(c.var.db, c.var.team.id), 200);
