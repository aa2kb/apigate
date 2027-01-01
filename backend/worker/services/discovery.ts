import { and, eq, gt, sql } from "drizzle-orm";

import type { Db } from "../../db/client";
import { discovery, integrations } from "../../db/schema";
import { badRequest, conflict, notFound, HttpError } from "../lib/errors";
import { requirePresent } from "../lib/require-present";
import { logFailure } from "../log-failure";
import type { Bindings } from "../types";
import { runSql } from "./analytics";
import { discoverySql, hierarchy, initial, matches, remember, ROW_LIMIT } from "./discovery-model";
import type { Decisions, Row, Tree } from "./discovery-model";
import { getGateway } from "./gateways";
import { listPathGroups, toRule } from "./path-groups";

// Keep endpoint decisions in Postgres when the switch only needs two properties.
export async function groupingSettings(db: Db, teamId: string) {
  const [row] = await db
    .select({
      enabled: sql<boolean>`(${discovery.state}->>'enabled')::boolean`,
      review: sql<string>`${discovery.state}->>'review'`,
    })
    .from(discovery)
    .where(eq(discovery.teamId, teamId));
  if (row) {
    return { enabled: Boolean(row.enabled), review: JSON.parse(row.review) as Decisions["review"] };
  }
  const { enabled, review } = initial();
  return { enabled, review };
}

export async function load(db: Db, teamId: string) {
  const row = await db.query.discovery.findFirst({ where: eq(discovery.teamId, teamId) });
  return { teamId, revision: row?.revision ?? 0, state: row?.state ?? initial() };
}
export type Snapshot = Awaited<ReturnType<typeof load>>;

// Claim a review or commit an edit only if nobody else has changed the team's decisions.
export async function save(db: Db, snapshot: Snapshot) {
  const { teamId, state, revision } = snapshot;
  if (new TextEncoder().encode(JSON.stringify(state)).length > 1_500_000) {
    throw conflict("Discovery storage limit reached");
  }
  const next = { state, revision: revision + 1 };
  const write = revision
    ? db
        .update(discovery)
        .set(next)
        .where(and(eq(discovery.teamId, teamId), eq(discovery.revision, revision)))
    : db
        .insert(discovery)
        .values({ teamId, ...next })
        .onConflictDoNothing();
  const result = await write;
  if (!result.rowCount) throw conflict("Discovery changed. Refresh and try again.");
  snapshot.revision++;
}

type Scope = { integrationId?: string | undefined; gatewayId?: string | undefined };
type Page = { limit: number; cursor?: string | undefined };

async function readEndpoints(db: Db, teamId: string, scope: Scope & Partial<Page>) {
  const query = db
    .select({ id: integrations.id, name: integrations.name })
    .from(integrations)
    .where(
      and(
        eq(integrations.teamId, teamId),
        scope.integrationId ? eq(integrations.id, scope.integrationId) : undefined,
        scope.cursor && !scope.integrationId ? gt(integrations.id, scope.cursor) : undefined,
      ),
    );
  return scope.limit ? query.orderBy(integrations.id).limit(scope.limit + 1) : query;
}

export async function observe(
  db: Db,
  env: Pick<Bindings, "CF_ACCOUNT_ID" | "CF_ANALYTICS_TOKEN" | "OPENAI_API_KEY">,
  snapshot: Snapshot,
  scope: Scope = {},
) {
  const { teamId, state } = snapshot;
  const [endpoints, pathGroups] = await Promise.all([
    readEndpoints(db, teamId, scope),
    listPathGroups(db, teamId),
    scope.gatewayId && getGateway(db, teamId, scope.gatewayId),
  ]);
  if (scope.integrationId && endpoints.length === 0) throw notFound("Endpoint");
  const rules = pathGroups.map(toRule);
  const groups = await groupMetrics(env, snapshot, scope, endpoints, rules);
  return { enabled: state.enabled, review: state.review, ...groups };
}

export async function groupPage(db: Db, env: Bindings, teamId: string, query: Scope & Page) {
  const [snapshot, endpoints, pathGroups] = await Promise.all([
    load(db, teamId),
    readEndpoints(db, teamId, query),
    listPathGroups(db, teamId),
    query.gatewayId && getGateway(db, teamId, query.gatewayId),
  ]);
  if (query.integrationId && endpoints.length === 0) throw notFound("Endpoint");
  if (query.integrationId && query.cursor && query.integrationId <= query.cursor) {
    endpoints.length = 0;
  }
  const nextCursor =
    endpoints.length > query.limit ? (endpoints[query.limit - 1]?.id ?? null) : null;
  const groups = await groupMetrics(
    env,
    snapshot,
    query,
    endpoints.slice(0, query.limit),
    pathGroups.map(toRule),
  );
  return { ...groups, nextCursor };
}

async function groupMetrics(
  env: Pick<Bindings, "CF_ACCOUNT_ID" | "CF_ANALYTICS_TOKEN">,
  { teamId, state }: Snapshot,
  scope: Scope,
  endpoints: Awaited<ReturnType<typeof readEndpoints>>,
  rules: ReturnType<typeof toRule>[],
) {
  const history = rules.some((r) => r.appliesFrom > Date.now() - 86_400_000);
  const { available, rows } = await runSql<Row>(
    env,
    discoverySql({ teamId, integrationId: scope.integrationId }, history),
  );
  const tree = await hierarchy(
    teamId,
    endpoints,
    rows.slice(0, ROW_LIMIT),
    rules,
    state,
    scope.gatewayId,
  );
  return { available, truncated: rows.length > ROW_LIMIT, endpoints: tree };
}

export type Edit =
  | { enabled: boolean }
  | { integrationId: string; name: string; prefix: string; includeExisting?: boolean | undefined }
  | { integrationId: string; groupId: string; routeIds: string[] };
export function change(state: Decisions, tree: Tree, edit: Edit) {
  if (state.review.status === "Running") state.review.status = "Interrupted";
  remember(state, tree);
  if ("enabled" in edit) {
    state.enabled = edit.enabled;
    return;
  }
  const endpoint = tree.find((e) => e.id === edit.integrationId);
  if (!endpoint) throw notFound("Endpoint");
  const d = requirePresent(state.endpoints[endpoint.id], "endpoint decisions");
  if ("prefix" in edit) {
    const prefix = edit.prefix.replace(/\/+$/, "");
    if (
      d.groups.some((g) => g.name.toLowerCase() === edit.name.toLowerCase() || g.prefix === prefix)
    ) {
      throw conflict("This endpoint already has a group with that name or prefix.");
    }
    d.groups.push({ id: prefix, name: edit.name, prefix });
    for (const api of endpoint.ungrouped.apis) {
      if (matches(prefix, api.path)) {
        d.choices[api.id] = edit.includeExisting
          ? { groupId: prefix, source: "Manual" }
          : { groupId: null, source: "Ungrouped" };
      }
    }
    return;
  }
  if (!d.groups.some((g) => g.id === edit.groupId)) throw notFound("API group");
  const valid = new Set(endpoint.ungrouped.apis.map((a) => a.id));
  if (!edit.routeIds.every((id) => valid.has(id))) {
    throw badRequest("Select only current ungrouped APIs on this endpoint.");
  }
  for (const id of edit.routeIds) d.choices[id] = { groupId: edit.groupId, source: "Manual" };
}

export async function update(
  db: Db,
  env: Pick<Bindings, "CF_ACCOUNT_ID" | "CF_ANALYTICS_TOKEN" | "OPENAI_API_KEY">,
  teamId: string,
  edit: Edit,
) {
  const snapshot = await load(db, teamId);
  if ("enabled" in edit) {
    // A team can always opt out during an analytics outage. Keep the last saved
    // decisions if we cannot take a complete snapshot before pausing.
    let tree: Tree = [];
    if (!edit.enabled && snapshot.state.enabled) {
      const report = await observe(db, env, snapshot).catch(
        logFailure({ operation: "discovery.observe", fallback: null, traceId: teamId }),
      );
      if (report?.available && !report.truncated) tree = report.endpoints;
    }
    change(snapshot.state, tree, edit);
    await save(db, snapshot);
    return;
  }
  const current = await observe(db, env, snapshot, { integrationId: edit.integrationId });
  if (current.truncated && !("routeIds" in edit)) {
    throw new HttpError(409, "incomplete", "Too many routes to update safely.");
  }
  change(snapshot.state, current.endpoints, edit);
  await save(db, snapshot);
}
