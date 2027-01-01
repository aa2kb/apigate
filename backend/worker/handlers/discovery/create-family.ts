import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/discovery";
import type { AppEnv } from "../../types";
import { editDiscovery } from "./edit-discovery";

/** Create a discovery family for a route prefix. */
export const createFamily: RouteHandler<typeof routes.createFamily, AppEnv> = async (c) =>
  editDiscovery(c, c.req.valid("json"));
