import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import { connections, gatewayAccess, gatewayEndpoints, gatewayKeys, gateways, integrations, teamDomains } from "../../db/schema";
import { badRequest, conflict, notFound } from "../lib/errors";
import { defaultGatewayId, newId } from "../lib/ids";
import { now } from "../lib/time";
import { teamHost } from "./team-gateway";
import { uniqueRandomSlug } from "./team-slugs";

export async function getGateway(db: Db, teamId: string, id = defaultGatewayId(teamId)) {
  const row = await db.query.gateways.findFirst({ where: and(eq(gateways.id, id), eq(gateways.teamId, teamId)) });
  if (!row) throw notFound("Gateway");
  return row;
}

export async function listGateways(db: Db, teamId: string, base: string, id?: string) {
  const owned = and(eq(gateways.teamId, teamId), id ? eq(gateways.id, id) : undefined);
  const [rows, endpoints, keys, domains] = await db.batch([
    db.select().from(gateways).where(owned).orderBy(asc(gateways.createdAt)),
    db.select({ gatewayId: gateways.id, id: gatewayEndpoints.endpointId }).from(gateways)
      .innerJoin(gatewayEndpoints, eq(gateways.id, gatewayEndpoints.gatewayId)).where(owned),
    db.select({ gatewayId: gateways.id, id: gatewayAccess.keyId }).from(gateways)
      .innerJoin(gatewayAccess, eq(gateways.id, gatewayAccess.gatewayId)).where(owned),
    db.select().from(teamDomains).where(and(eq(teamDomains.teamId, teamId), eq(teamDomains.isPrimary, true), eq(teamDomains.status, "active"))),
  ]);
  if (id && !rows.length) throw notFound("Gateway");
  return rows.map((row) => {
    const host = teamHost(row.slug, base);
    return {
      id: row.id, teamId: row.teamId, slug: row.slug, name: row.name, createdAt: row.createdAt, host, isDefault: row.id === defaultGatewayId(teamId),
      primaryHost: domains.find((d) => d.gatewayId === row.id)?.hostname ?? host,
      endpointIds: endpoints.filter((e) => e.gatewayId === row.id).map((e) => e.id),
      keyIds: keys.filter((k) => k.gatewayId === row.id).map((k) => k.id),
    };
  });
}

/** Only names and relationship fields. Never select key material or provider configuration. */
export async function network(db: Db, teamId: string, base: string, id?: string) {
  const rows = await listGateways(db, teamId, base, id);
  const [endpoints, keys, auth] = await db.batch([
    db.select({ id: integrations.id, name: integrations.name, routePath: integrations.routePath, connectionId: integrations.connectionId })
      .from(integrations).where(eq(integrations.teamId, teamId)),
    db.select({ id: gatewayKeys.id, name: gatewayKeys.name, integrationId: gatewayKeys.integrationId, expiresAt: gatewayKeys.expiresAt })
      .from(gatewayKeys).where(and(eq(gatewayKeys.teamId, teamId), isNull(gatewayKeys.revokedAt))),
    db.select({ id: connections.id, name: connections.name }).from(connections).where(eq(connections.teamId, teamId)),
  ]);
  const visible = endpoints.filter((e) => rows.some((g) => g.endpointIds.includes(e.id)));
  return {
    gateways: rows, endpoints: visible, keys: keys.filter((k) => rows.some((g) => g.keyIds.includes(k.id))),
    auth: auth.filter((a) => visible.some((e) => e.connectionId === a.id)),
  };
}

type Change = { name?: string; endpointIds?: string[]; keyIds?: string[] };
type Item = Parameters<Db["batch"]>[0][number];
type Batch = [Item, ...Item[]];

async function apply(db: Db, changes: Batch) {
  try {
    await db.batch(changes);
  } catch (error) {
    const message = String((error as Error).cause ?? error);
    if (message.includes("Gateway route conflict")) throw conflict("Two endpoints would use the same method and path on this gateway.");
    if (/Invalid gateway assignment|FOREIGN KEY/.test(message)) throw badRequest("Select resources in this team.");
    if (message.includes("UNIQUE")) throw conflict("Choose a unique gateway name or address.");
    throw error;
  }
}

/** json_each binds an entire selection once, including large teams. The database checks
 * both ends of each link and route uniqueness before committing the batch. */
export async function saveGateway(db: Db, teamId: string, input: Change, actor: string, existing?: string) {
  const id = existing ?? newId("gw");
  if (existing) await getGateway(db, teamId, id);
  if (!existing && !input.name) throw badRequest("Enter a gateway name.");
  const changes: Batch = existing
    ? [db.update(gateways).set(input.name ? { name: input.name } : { name: sql`name` }).where(and(eq(gateways.teamId, teamId), eq(gateways.id, id)))]
    : [db.insert(gateways).values({ id, teamId, createdBy: actor, name: input.name!, slug: await uniqueRandomSlug(db), createdAt: now() })];
  if (input.endpointIds) {
    changes.push(db.delete(gatewayEndpoints).where(eq(gatewayEndpoints.gatewayId, id)));
    changes.push(db.insert(gatewayEndpoints).select(sql`SELECT ${id}, value FROM json_each(${JSON.stringify(input.endpointIds)})`));
  }
  if (input.keyIds) {
    changes.push(db.delete(gatewayAccess).where(eq(gatewayAccess.gatewayId, id)));
    changes.push(db.insert(gatewayAccess).select(sql`SELECT ${id}, value FROM json_each(${JSON.stringify(input.keyIds)})`));
  }
  await apply(db, changes);
  return id;
}

export async function assign(db: Db, teamId: string, type: "key" | "endpoint", id: string, ids: string[]) {
  const resource = type === "key" ? gatewayKeys : integrations;
  const [owned] = await db.select({ id: resource.id }).from(resource).where(and(eq(resource.id, id), eq(resource.teamId, teamId)));
  if (!owned) throw notFound("Resource");
  const selection = JSON.stringify(ids);
  await apply(db, type === "key" ? [
    db.delete(gatewayAccess).where(eq(gatewayAccess.keyId, id)),
    db.insert(gatewayAccess).select(sql`SELECT value, ${id} FROM json_each(${selection})`),
  ] : [
    db.delete(gatewayEndpoints).where(eq(gatewayEndpoints.endpointId, id)),
    db.insert(gatewayEndpoints).select(sql`SELECT value, ${id} FROM json_each(${selection})`),
  ]);
}
