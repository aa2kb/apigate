import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/discovery";
import type { AppEnv } from "../../types";
import { editDiscovery } from "./edit-discovery";

/** Change the team’s discovery setting. */
export const setDiscovery: RouteHandler<typeof routes.setDiscovery, AppEnv> = async (c) =>
  editDiscovery(c, c.req.valid("json"));
