import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/domains";
import { blockedDomains } from "../../gateway/blocked-domains";
import { saasClient } from "../../services/cloudflare-saas";
import * as domains from "../../services/team-domains";
import type { AppEnv } from "../../types";
import { auditGateway } from "../gateways/audit-gateway";
import { currentGateway } from "./current-gateway";
import { customDomainDto } from "./custom-domain-dto";

/** Register an allowed hostname for the gateway and audit its creation. */
export const addDomain: RouteHandler<typeof routes.addDomain, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const client = saasClient(c.env);
  const { hostname } = c.req.valid("json");
  const blocked = blockedDomains(c.env);
  const gateway = await currentGateway(c);
  const row = await domains.addDomain(db, client, {
    team,
    input: hostname,
    blocked,
    gatewayId: gateway.id,
  });
  await auditGateway(c, {
    action: "domain.added",
    targetId: row.id,
    metadata: { hostname: row.hostname },
  });
  return c.json(customDomainDto(row), 201);
};
