import type { RouteHandler } from "@hono/zod-openapi";

import type * as routes from "../../api/domains";
import * as domains from "../../services/team-domains";
import type { AppEnv } from "../../types";
import { auditGateway } from "../gateways/audit-gateway";
import { currentGateway } from "./current-gateway";
import { domainsView } from "./domains-view";

/** Restore the gateway’s team address and audit the change. */
export const clearPrimaryDomain: RouteHandler<typeof routes.clearPrimaryDomain, AppEnv> = async (
  c,
) => {
  const { db, team } = c.var;
  const gateway = await currentGateway(c);
  await domains.clearPrimary(db, team.id, gateway.id);
  await auditGateway(c, { action: "domain.primary_cleared", targetId: gateway.id, metadata: {} });
  return c.json(await domainsView(c), 200);
};
