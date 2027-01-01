import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";

import { transaction } from "../../db/client";
import type { Db } from "../../db/client";
import {
  gateways,
  identitySettings as prefs,
  integrations,
  profileFields as fields,
  userRequests as events,
} from "../../db/schema";
import type { Cipher } from "../lib/crypto";
import { notFound } from "../lib/errors";
import type { Profile, Directory, Detail, Field } from "../schemas-identity";
import { recordAudit } from "./audit";
import { DAY } from "./identity-review";

async function retention(db: Db, teamId: string) {
  return (
    (await db.query.identitySettings.findFirst({ where: eq(prefs.teamId, teamId) }))?.days ?? 7
  );
}
const scope = {
  gatewayId: events.gatewayId,
  gateway: sql<string>`coalesce(${gateways.name},'Deleted gateway')`,
  endpointId: events.endpointId,
  endpoint: integrations.name,
};
const gatewayJoin = and(eq(gateways.id, events.gatewayId), eq(gateways.teamId, events.teamId));
const endpointJoin = and(
  eq(integrations.id, events.endpointId),
  eq(integrations.teamId, events.teamId),
);

async function hydrate(db: Db, cipher: Cipher, teamId: string, ids: string[], since: number) {
  if (ids.length === 0) return [];
  const [seen, values] = await transaction(
    db,
    (tx) => [
      tx
        .select({
          ...scope,
          profileId: events.profileId,
          first: sql<number>`min(${events.at})`.mapWith(Number),
          last: sql<number>`max(${events.at})`.mapWith(Number),
        })
        .from(events)
        .innerJoin(integrations, endpointJoin)
        .leftJoin(gateways, gatewayJoin)
        .where(
          and(eq(events.teamId, teamId), inArray(events.profileId, ids), gte(events.at, since)),
        )
        .groupBy(
          events.profileId,
          events.gatewayId,
          events.endpointId,
          gateways.name,
          integrations.name,
        ),
      tx
        .select()
        .from(fields)
        .where(
          and(eq(fields.teamId, teamId), inArray(fields.profileId, ids), gte(fields.at, since)),
        )
        .orderBy(desc(fields.at)),
    ],
    true,
  );
  const profiles: Profile[] = [];
  for (const profileId of ids) {
    const scopes = seen.filter((s) => s.profileId === profileId);
    if (scopes.length === 0) continue;
    const p: Profile = {
      profileId,
      first: Math.min(...scopes.map((s) => s.first)),
      last: Math.max(...scopes.map((s) => s.last)),
      scopes,
      sources: [],
      email: "",
      firstName: "",
      lastName: "",
      displayName: "",
      id: "",
      namespace: "",
      kind: "",
    };
    for (const v of values) {
      if (v.profileId !== profileId) continue;
      const endpoint = scopes.find((s) => s.endpointId === v.endpointId)?.endpoint;
      if (!endpoint) continue;
      const field = v.field as Field;
      if (!p[field]) {
        const data = JSON.parse(await cipher.decrypt(v.valueEnc));
        p[field] = data.value;
        p.kind = data.kind;
        p.namespace = data.namespace;
      }
      p.sources.push({ field, endpoint, source: v.source, at: v.at });
    }
    if (p.id) profiles.push(p);
  }
  return profiles;
}
export async function listUsers(
  db: Db,
  cipher: Cipher,
  teamId: string,
  query: {
    gatewayId?: string | undefined;
    integrationId?: string | undefined;
    q?: string | undefined;
    offset?: number | undefined;
  },
  time = Date.now(),
): Promise<Directory> {
  const days = await retention(db, teamId);
  const since = time - days * DAY;
  const where = and(
    eq(events.teamId, teamId),
    gte(events.at, since),
    query.gatewayId ? eq(events.gatewayId, query.gatewayId) : undefined,
    query.integrationId ? eq(events.endpointId, query.integrationId) : undefined,
  );
  const q = query.q?.trim().toLowerCase();
  const offset = query.offset ?? 0;
  const rows = await db
    .select({ id: events.profileId })
    .from(events)
    .where(where)
    .groupBy(events.profileId)
    .orderBy(desc(sql`max(${events.at})`), asc(events.profileId))
    .limit(26)
    .offset(offset);
  const users = await hydrate(
    db,
    cipher,
    teamId,
    rows.slice(0, 25).map((r) => r.id),
    since,
  );
  return {
    users: users.filter(
      (p) =>
        !q ||
        [p.id, `${p.firstName} ${p.lastName}`, p.email, p.displayName].some((v) =>
          v.toLowerCase().includes(q),
        ),
    ),
    next: rows.length > 25 ? offset + 25 : null,
    days,
  };
}
type Filters = {
  range?: string | undefined;
  errorsOnly?: string | undefined;
  offset?: number | undefined;
  section?: "profile" | "totals" | "trend" | "activity" | undefined;
};
type Projection = Partial<Detail> & { days: number; next?: number | null };
export function userDetail(
  db: Db,
  cipher: Cipher,
  teamId: string,
  profileId: string,
  filters: Filters & { section?: undefined },
  time?: number,
): Promise<Detail>;
export function userDetail(
  db: Db,
  cipher: Cipher,
  teamId: string,
  profileId: string,
  filters: Filters,
  time?: number,
): Promise<Projection>;
export async function userDetail(
  db: Db,
  cipher: Cipher,
  teamId: string,
  profileId: string,
  filters: Filters,
  time = Date.now(),
): Promise<Projection> {
  const days = await retention(db, teamId);
  const { section, offset = 0 } = filters;
  const since = time - days * DAY;
  if (section === "profile") {
    const [user] = await hydrate(db, cipher, teamId, [profileId], since);
    if (!user) throw notFound("User profile");
    return { days, user };
  }
  const duration = (filters.range === "24h" ? 1 : 7) * DAY;
  const start = time - duration;
  const size = duration === DAY ? 24 : 7;
  const width = duration / size;
  const where = and(
    eq(events.teamId, teamId),
    eq(events.profileId, profileId),
    gte(events.at, Math.max(start, time - days * DAY)),
    lt(events.at, time + 1),
  );
  const bucket = sql<number>`cast((${events.at}-${start}) / ${width} as integer)`;
  const totalsQuery = (db: Db) =>
    db
      .select({
        requests: sql<number>`count(*)::int`,
        errorRate: sql<number>`coalesce(round(avg((${events.status}>=400)::int)*100,2),0)::float8`,
        average: sql<number>`coalesce(round(avg(${events.ms})),0)::float8`,
        endpoints: sql<number>`count(distinct ${events.endpointId})::int`,
      })
      .from(events)
      .where(where);
  const trendQuery = (db: Db) =>
    db
      .select({
        bucket,
        errors: sql<number>`sum((${events.status}>=400)::int)::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(events)
      .where(where)
      .groupBy(sql`1`);
  const pageQuery = (db: Db) =>
    db
      .select({
        ...scope,
        route: events.route,
        status: events.status,
        ms: events.ms,
        at: events.at,
      })
      .from(events)
      .innerJoin(integrations, endpointJoin)
      .leftJoin(gateways, gatewayJoin)
      .where(and(where, filters.errorsOnly === "true" ? gte(events.status, 400) : undefined))
      .orderBy(desc(events.at), desc(events.requestId))
      .limit(section ? 26 : 100)
      .offset(offset);
  // Check retained identity without reading encrypted fields for the traffic views.
  const exists = (db: Db) =>
    db
      .select({ id: fields.profileId })
      .from(fields)
      .where(
        and(
          eq(fields.teamId, teamId),
          eq(fields.profileId, profileId),
          eq(fields.field, "id"),
          gte(fields.at, since),
        ),
      )
      .limit(1);
  if (section === "activity") {
    const [found, rows] = await transaction(db, (tx) => [exists(tx), pageQuery(tx)], true);
    if (found.length === 0) throw notFound("User profile");
    return { days, activity: rows.slice(0, 25), next: rows.length > 25 ? offset + 25 : null };
  }
  if (section === "totals") {
    const [found, [stats]] = await transaction(db, (tx) => [exists(tx), totalsQuery(tx)], true);
    if (found.length === 0) throw notFound("User profile");
    return { days, ...stats };
  }
  if (section === "trend") {
    const [found, points] = await transaction(db, (tx) => [exists(tx), trendQuery(tx)], true);
    if (found.length === 0) throw notFound("User profile");
    return { days, trend: makeTrend(points, start, size, width) };
  }
  const [[user], [[stats], points, activity]] = await Promise.all([
    hydrate(db, cipher, teamId, [profileId], since),
    transaction(db, (tx) => [totalsQuery(tx), trendQuery(tx), pageQuery(tx)], true),
  ]);
  if (!user) throw notFound("User profile");
  return { user, days, ...stats, trend: makeTrend(points, start, size, width), activity };
}

function makeTrend(
  points: { bucket: number; count: number; errors: number }[],
  start: number,
  size: number,
  width: number,
) {
  const trend = Array.from({ length: size }, (_, i) => ({
    at: start + width * i,
    count: 0,
    errors: 0,
  }));
  for (const p of points) {
    const b = trend[Math.min(size - 1, p.bucket)];
    if (!b) continue;
    b.count += p.count;
    b.errors += p.errors;
  }
  return trend;
}
export async function erase(db: Db, teamId: string, actorUserId: string, id: string) {
  const [removed] = await transaction(db, (tx) => [
    tx.delete(events).where(and(eq(events.teamId, teamId), eq(events.profileId, id))),
    tx.delete(fields).where(and(eq(fields.teamId, teamId), eq(fields.profileId, id))),
  ]);
  if (!removed.rowCount) throw notFound("User profile");
  await recordAudit(db, { teamId, actorUserId, action: "users.erased" });
}
export async function setRetention(db: Db, teamId: string, actorUserId: string, days: number) {
  const cutoff = Date.now() - days * DAY;
  await transaction(db, (tx) => [
    tx
      .insert(prefs)
      .values({ teamId, days })
      .onConflictDoUpdate({ target: prefs.teamId, set: { days } }),
    tx.delete(events).where(and(eq(events.teamId, teamId), lt(events.at, cutoff))),
    tx.delete(fields).where(and(eq(fields.teamId, teamId), lt(fields.at, cutoff))),
  ]);
  await recordAudit(db, { teamId, actorUserId, action: "users.retention", metadata: { days } });
}
