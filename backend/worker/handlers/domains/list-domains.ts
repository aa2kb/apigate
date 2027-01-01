import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/domains";
import type { AppEnv } from "../../types";
import { domainsView } from "./domains-view";

/** Return both team and custom addresses for the selected gateway. */
export const listDomains: RouteHandler<typeof routes.listDomains, AppEnv> = async (c) =>
  c.json(await domainsView(c), 200);
