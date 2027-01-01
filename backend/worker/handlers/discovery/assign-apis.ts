import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/discovery";
import type { AppEnv } from "../../types";
import { editDiscovery } from "./edit-discovery";

/** Assign observed routes to a discovery group. */
export const assignApis: RouteHandler<typeof routes.assignApis, AppEnv> = async (c) =>
  editDiscovery(c, c.req.valid("json"));
