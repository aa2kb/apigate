import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/domains";
import { saasClient } from "../../services/cloudflare-saas";
import * as domains from "../../services/team-domains";
import type { AppEnv } from "../../types";
import { auditGateway } from "../gateways/audit-gateway";
import { currentGateway } from "./current-gateway";

/** Release a hostname owned by this gateway and record the removal. */
export const removeDomain: RouteHandler<typeof routes.removeDomain, AppEnv> = async (c) => {
  const { db, team } = c.var;
  const gateway = await currentGateway(c);
  const domain = await domains.getDomain(db, {
    teamId: team.id,
    domainId: c.req.valid("param").domainId,
    gatewayId: gateway.id,
  });
  await domains.removeDomain(db, saasClient(c.env), domain);
  await auditGateway(c, {
    action: "domain.removed",
    targetId: domain.id,
    metadata: { hostname: domain.hostname },
  });
  return c.json({ ok: true as const }, 200);
};
