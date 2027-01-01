import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/domains";
import * as slugs from "../../services/team-slugs";
import type { AppEnv } from "../../types";
import { currentGateway } from "./current-gateway";

/** Check whether the proposed slug is available to this gateway. */
export const checkSlug: RouteHandler<typeof routes.checkSlug, AppEnv> = async (c) => {
  const gateway = await currentGateway(c);
  return c.json(
    await slugs.checkSlug(c.var.db, c.req.valid("query").slug, {
      teamId: c.var.team.id,
      gatewayId: gateway.id,
    }),
    200,
  );
};
