import { eq } from "drizzle-orm";

import type { Db } from "../../db/client";
import { gatewayKeys } from "../../db/schema";
import type { Integration, identityRules } from "../../db/schema";
import { empty } from "../schemas-identity";
import type { Settings } from "../schemas-identity";
import { endpointRule } from "./identity-rule/endpoint-rule";
import { getIntegration } from "./integrations/get-integration";

type SavedRule = typeof identityRules.$inferSelect;

/** The unexpired keys of a team that open this endpoint. */
async function listActiveKeys(
  db: Db,
  teamId: string,
  endpointId: string,
): Promise<Settings["keys"]> {
  const keys = await db
    .select({
      id: gatewayKeys.id,
      name: gatewayKeys.name,
      endpoint: gatewayKeys.integrationId,
      expires: gatewayKeys.expiresAt,
    })
    .from(gatewayKeys)
    .where(eq(gatewayKeys.teamId, teamId));
  const time = Date.now();
  return keys
    .filter(({ endpoint }) => endpoint === null || endpoint === endpointId)
    .filter(({ expires }) => expires === null || expires > time)
    .map(({ id, name }) => ({ id, name }));
}

function describeStatus(endpoint: Integration, saved: SavedRule | undefined): string {
  if (!endpoint.logRequests) return "Logging off";
  const rule = saved?.config ?? empty;
  if (!rule.jwt && !rule.server) return "Awaiting trust";
  return rule.automatic ? (saved?.status ?? "Pending") : "Paused · Manual";
}

/** How users of an endpoint are recognised: its rule, the keys it can trust, its history and its status. */
export async function getIdentitySettings(
  db: Db,
  teamId: string,
  endpointId: string,
): Promise<Settings> {
  const { integration } = await getIntegration(db, teamId, endpointId);
  const saved = await db.query.identityRules.findFirst({
    where: endpointRule({ teamId, endpointId }),
  });
  return {
    rule: saved?.config ?? empty,
    keys: await listActiveKeys(db, teamId, endpointId),
    logging: integration.logRequests,
    revision: saved?.revision ?? 0,
    history: saved?.history ?? [],
    reviewed: saved?.reviewed ?? 0,
    status: describeStatus(integration, saved),
  };
}
