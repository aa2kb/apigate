import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/domains";
import { hostOrigin } from "../../lib/host-origin";
import * as domains from "../../services/team-domains";
import { teamHost as gatewayHost } from "../../services/team-gateway";
import * as slugs from "../../services/team-slugs";
import type { AppEnv } from "../../types";
import { currentGateway } from "./current-gateway";

/** Return the selected gateway’s active address and next rename time. */
export const domainAddress: RouteHandler<typeof routes.domainAddress, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const [gateway, primary] = await Promise.all([
    currentGateway(c),
    domains.primaryDomain(db, team.id, c.req.valid("query").gatewayId),
  ]);
  const host = gatewayHost(gateway.slug, c.env.GATEWAY_BASE_DOMAIN);
  return c.json(
    {
      nextAllowedAt: slugs.nextAllowedAt(gateway.slugChangedAt),
      gatewayOrigin: hostOrigin(c.env.PUBLIC_URL, primary?.hostname ?? host),
      slug: gateway.slug,
      teamHost: host,
    },
    200,
  );
};
