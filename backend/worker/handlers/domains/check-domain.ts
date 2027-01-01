import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/domains";
import { saasClient } from "../../services/cloudflare-saas";
import * as domains from "../../services/team-domains";
import type { AppEnv } from "../../types";
import { currentGateway } from "./current-gateway";
import { customDomainDto } from "./custom-domain-dto";

/** Refresh provider verification status for a domain owned by this gateway. */
export const checkDomain: RouteHandler<typeof routes.checkDomain, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const gateway = await currentGateway(c);
  const domain = await domains.getDomain(db, {
    teamId: team.id,
    domainId: c.req.valid("param").domainId,
    gatewayId: gateway.id,
  });
  return c.json(customDomainDto(await domains.refreshDomain(db, saasClient(c.env), domain)), 200);
};
