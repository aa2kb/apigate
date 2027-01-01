import { and, eq, asc } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { transaction } from "../../../db/client";
import { gateways, teamDomains, gatewayEndpoints, gatewayAccess } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import { defaultGatewayId } from "../../lib/ids";
import { teamHost } from "../team-gateway";

export type GatewayListing = Pick<
  typeof gateways.$inferSelect,
  "id" | "teamId" | "slug" | "name" | "createdAt"
> & {
  host: string;
  isDefault: boolean;
  primaryHost: string;
  endpointIds: string[];
  keyIds: string[];
};

function activeDomains(tx: Db, teamId: string): PromiseLike<(typeof teamDomains.$inferSelect)[]> {
  return tx
    .select()
    .from(teamDomains)
    .where(
      and(
        eq(teamDomains.teamId, teamId),
        eq(teamDomains.isPrimary, true),
        eq(teamDomains.status, "active"),
      ),
    );
}

/** List a team’s gateways with the endpoint and key links in a single snapshot. */
export async function listGateways(
  db: Db,
  teamId: string,
  { base, id }: { base: string; id?: string | undefined },
): Promise<GatewayListing[]> {
  const owned = and(eq(gateways.teamId, teamId), id ? eq(gateways.id, id) : undefined);
  const [rows, endpoints, keys, domains] = await transaction(
    db,
    (tx) => [
      tx.select().from(gateways).where(owned).orderBy(asc(gateways.createdAt)),
      tx
        .select({ gatewayId: gateways.id, id: gatewayEndpoints.endpointId })
        .from(gateways)
        .innerJoin(gatewayEndpoints, eq(gateways.id, gatewayEndpoints.gatewayId))
        .where(owned),
      tx
        .select({ gatewayId: gateways.id, id: gatewayAccess.keyId })
        .from(gateways)
        .innerJoin(gatewayAccess, eq(gateways.id, gatewayAccess.gatewayId))
        .where(owned),
      activeDomains(tx, teamId),
    ],
    "snapshot",
  );
  if (id && rows.length === 0) throw notFound("Gateway");
  return rows.map((row) => {
    const host = teamHost(row.slug, base);
    return {
      id: row.id,
      teamId: row.teamId,
      slug: row.slug,
      name: row.name,
      createdAt: row.createdAt,
      host,
      isDefault: row.id === defaultGatewayId(teamId),
      primaryHost: domains.find((d) => d.gatewayId === row.id)?.hostname ?? host,
      endpointIds: endpoints.filter((e) => e.gatewayId === row.id).map((e) => e.id),
      keyIds: keys.filter((k) => k.gatewayId === row.id).map((k) => k.id),
    };
  });
}
