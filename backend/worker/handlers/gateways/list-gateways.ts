import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/gateways";
import type { AppEnv } from "../../types";
import { readGateways } from "./read-gateways";

/** List the team’s gateways and their assignments. */
export const listGateways: RouteHandler<typeof routes.listGateways, AppEnv> = async (c) =>
  c.json(await readGateways(c), 200);
