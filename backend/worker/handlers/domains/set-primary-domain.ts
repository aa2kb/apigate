import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/domains";
import * as domains from "../../services/team-domains";
import type { AppEnv } from "../../types";
import { auditGateway } from "../gateways/audit-gateway";
import { currentGateway } from "./current-gateway";
import { domainsView } from "./domains-view";

/** Select a verified primary hostname and return the updated domain view. */
export const setPrimaryDomain: RouteHandler<typeof routes.setPrimaryDomain, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const gateway = await currentGateway(c);
  const domain = await domains.setPrimary(db, {
    teamId: team.id,
    domainId: c.req.valid("param").domainId,
    gatewayId: gateway.id,
  });
  await auditGateway(c, {
    action: "domain.primary_set",
    targetId: domain.id,
    metadata: { hostname: domain.hostname },
  });
  return c.json(await domainsView(c), 200);
};
