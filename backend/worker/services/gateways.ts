import { and, asc, eq, sql } from "drizzle-orm";

import { transaction } from "../../db/client";
import type { Db } from "../../db/client";
import {
  gatewayAccess,
  gatewayEndpoints,
  gatewayKeys,
  gateways,
  integrations,
  teamDomains,
} from "../../db/schema";
import { badRequest, notFound } from "../lib/errors";
import { defaultGatewayId, newId } from "../lib/ids";
import { requirePresent } from "../lib/require-present";
import { now } from "../lib/time";
import { applyGatewayEdit } from "./apply-gateway-edit";
import type { Batch } from "./apply-gateway-edit";
import { teamHost } from "./team-gateway";
import { uniqueRandomSlug } from "./team-slugs";

/** Find a gateway only if the team owns it. */
export async function getGateway(
  db: Db,
  teamId: string,
  id = defaultGatewayId(teamId),
): Promise<typeof gateways.$inferSelect> {
  const row = await db.query.gateways.findFirst({
    where: and(eq(gateways.id, id), eq(gateways.teamId, teamId)),
  });
  if (!row) throw notFound("Gateway");
  return row;
}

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
  base: string,
  id?: string,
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

type Change = {
  name?: string | undefined;
  endpointIds?: string[] | undefined;
  keyIds?: string[] | undefined;
};
function replaceLinks(tx: Db, id: string, input: Change): PromiseLike<unknown>[] {
  const changes: PromiseLike<unknown>[] = [];
  if (input.endpointIds) {
    changes.push(
      tx.delete(gatewayEndpoints).where(eq(gatewayEndpoints.gatewayId, id)),
      tx
        .insert(gatewayEndpoints)
        .select(
          sql`SELECT ${id}, value FROM jsonb_array_elements_text(${JSON.stringify(input.endpointIds)}::jsonb)`,
        ),
    );
  }
  if (input.keyIds) {
    changes.push(
      tx.delete(gatewayAccess).where(eq(gatewayAccess.gatewayId, id)),
      tx
        .insert(gatewayAccess)
        .select(
          sql`SELECT ${id}, value FROM jsonb_array_elements_text(${JSON.stringify(input.keyIds)}::jsonb)`,
        ),
    );
  }

  return changes;
}

/** jsonb_array_elements_text binds an entire selection once, including large teams. The database checks
 * both ends of each link and route uniqueness before committing the batch. */
export async function saveGateway(
  db: Db,
  teamId: string,
  input: Change,
  actor: string,
  existing?: string,
): Promise<string> {
  const id = existing ?? newId("gw");
  if (existing) await getGateway(db, teamId, id);
  if (!existing && !input.name) throw badRequest("Enter a gateway name.");
  const slug = existing ? "" : await uniqueRandomSlug(db);
  await applyGatewayEdit(db, (tx) => {
    const changes: Batch = existing
      ? [
          tx
            .update(gateways)
            .set(input.name ? { name: input.name } : { name: sql`name` })
            .where(and(eq(gateways.teamId, teamId), eq(gateways.id, id))),
        ]
      : [
          tx.insert(gateways).values({
            id,
            teamId,
            createdBy: actor,
            name: requirePresent(input.name, "gateway name"),
            slug,
            createdAt: now(),
          }),
        ];
    changes.push(...replaceLinks(tx, id, input));
    return changes;
  });
  return id;
}

/** Replace the gateways for a team-owned resource in one transaction. */
export async function assign(
  db: Db,
  teamId: string,
  type: "key" | "endpoint",
  id: string,
  ids: string[],
): Promise<void> {
  const resource = type === "key" ? gatewayKeys : integrations;
  const [owned] = await db
    .select({ id: resource.id })
    .from(resource)
    .where(and(eq(resource.id, id), eq(resource.teamId, teamId)));
  if (!owned) throw notFound("Resource");
  const selection = JSON.stringify(ids);
  await applyGatewayEdit(db, (tx) =>
    type === "key"
      ? [
          tx.delete(gatewayAccess).where(eq(gatewayAccess.keyId, id)),
          tx
            .insert(gatewayAccess)
            .select(sql`SELECT value, ${id} FROM jsonb_array_elements_text(${selection}::jsonb)`),
        ]
      : [
          tx.delete(gatewayEndpoints).where(eq(gatewayEndpoints.endpointId, id)),
          tx
            .insert(gatewayEndpoints)
            .select(sql`SELECT value, ${id} FROM jsonb_array_elements_text(${selection}::jsonb)`),
        ],
  );
}
