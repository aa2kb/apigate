import type { Family, Choice, Decisions } from "../../db/schema";
import { sha256Hex } from "../lib/hash";
import { defaultGatewayId } from "../lib/ids";
import { buildResolver, learnPositions, resolvePath } from "../lib/path-groups";
import type { GroupRule } from "../lib/path-groups";
import { parseTime } from "./analytics";
import { DATASET, whereSql } from "./analytics-sql";
import type { Scope } from "./analytics-sql";

export const ROW_LIMIT = 5000;
export type Row = {
  endpoint: string;
  gateway: string;
  method: string;
  path: string;
  t: string;
  requests: number | string;
  successes: number | string;
  errors: number | string;
  duration_sum: number | string;
  timed: number | string;
};
export type { Decisions } from "../../db/schema";
export const initial = (): Decisions => ({
  enabled: true,
  endpoints: {},
  review: { at: null, status: "Pending", assigned: 0, reviewed: 0 },
});

// Preserve rule effective times at the same hourly resolution as the 24h APIs report.
// Analytics Engine requires both IF branches for weighted milliseconds to be Double.
// Every gateway log point has double1 in milliseconds, including zero for a fast call.
export function discoverySql(scope: Scope, history: boolean) {
  const bucket = history ? "toStartOfInterval(timestamp, INTERVAL '1' HOUR)" : "max(timestamp)";
  return `SELECT blob2 AS endpoint, blob10 AS gateway, blob3 AS method, blob6 AS path, ${bucket} AS t,
    SUM(_sample_interval) AS requests,
    SUM(IF(double2 >= 200 AND double2 < 300, _sample_interval, 0)) AS successes,
    SUM(IF(double2 >= 400 AND double2 < 600, _sample_interval, 0)) AS errors,
    SUM(IF(double1 >= 0, _sample_interval * double1, 0.0)) AS duration_sum,
    SUM(IF(double1 >= 0, _sample_interval, 0)) AS timed
    FROM ${DATASET} ${whereSql(scope, "24h")}
    GROUP BY endpoint, gateway, method, path${history ? ", t" : ""}
    ORDER BY requests DESC LIMIT ${ROW_LIMIT + 1} FORMAT JSON`;
}

const totals = () => ({ requests: 0, successes: 0, errors: 0, duration_sum: 0, timed: 0 });
type Totals = ReturnType<typeof totals>;
function add(to: Totals, r: Row | Totals) {
  for (const key of Object.keys(to) as (keyof Totals)[]) to[key] += Number(r[key]);
}
function metrics(t: Totals) {
  const rate = (n: number) => (t.requests ? Math.round((10_000 * n) / t.requests) / 100 : null);
  return {
    requests: t.requests,
    successRate: rate(t.successes),
    errorRate: rate(t.errors),
    avgMs: t.timed ? Math.round(t.duration_sum / t.timed) : null,
  };
}

export const matches = (prefix: string, path: string) =>
  path === prefix || path.startsWith(`${prefix}/`);
const resources: ReadonlySet<string> = new Set(
  "users accounts cases messages orders products reports tickets teams tasks projects customers payments invoices items events files contacts comments jobs profiles subscriptions sessions organizations".split(
    " ",
  ),
);
function pattern(path: string): Family | undefined {
  const [, prefix, word] = /^(\/(?:api\/)?(?:v\d+\/)?([a-z]+))(?:\/|$)/.exec(path) ?? [];
  if (!prefix || !word || !resources.has(word)) return undefined;
  return {
    id: prefix,
    prefix,
    name: word === "messages" ? "Messaging" : word.charAt(0).toUpperCase() + word.slice(1),
  };
}

export type Endpoint = { id: string; name: string };
export async function hierarchy(
  team: string,
  endpoints: Endpoint[],
  rows: Row[],
  rules: GroupRule[],
  state: Decisions,
  gatewayId?: string,
) {
  const byEndpoint = new Map<string, Row[]>();
  for (const row of rows) {
    const list = byEndpoint.get(row.endpoint) ?? [];
    list.push(row);
    byEndpoint.set(row.endpoint, list);
  }
  return Promise.all(
    endpoints.map(async (endpoint) => {
      const records = byEndpoint.get(endpoint.id) ?? [];
      const resolver = buildResolver(rules, learnPositions(records.map((r) => r.path || "/")));
      const decision = state.endpoints[endpoint.id];
      const definitions = new Map(decision?.groups.map((g) => [g.id, g]));
      const routes = new Map<string, { method: string; path: string; counts: Totals }>();
      for (const r of records) {
        const at = Math.floor(parseTime(r.t) / 3_600_000) * 3_600_000 + 3_599_999;
        const path = resolvePath(resolver, r.method, r.path || "/", at).template;
        const key = `${r.method} ${path}`;
        const route = routes.get(key) ?? { method: r.method, path, counts: totals() };
        if (!gatewayId || (r.gateway || defaultGatewayId(team)) === gatewayId) add(route.counts, r);
        routes.set(key, route);
        if (state.enabled) {
          const automatic = pattern(path);
          if (automatic && !definitions.has(automatic.id)) definitions.set(automatic.id, automatic);
        }
      }
      const groups = [...definitions.values()].sort(
        (a, b) => b.prefix.length - a.prefix.length || a.prefix.localeCompare(b.prefix),
      );
      const assigned = await Promise.all(
        [...routes].map(async ([key, route]) => {
          const id = await sha256Hex(`${endpoint.id}:${key}`);
          const saved = decision?.choices[id];
          const inferred = state.enabled && groups.find((g) => matches(g.prefix, route.path));
          const choice: Choice =
            saved ??
            (inferred
              ? { groupId: inferred.id, source: "Pattern" }
              : { groupId: null, source: "Ungrouped" });
          return { ...route, ...choice, id };
        }),
      );
      const buckets = new Map<string | null, typeof assigned>();
      for (const r of assigned) {
        if (!r.counts.requests) continue;
        const list = buckets.get(r.groupId) ?? [];
        list.push(r);
        buckets.set(r.groupId, list);
      }
      const summarize = (id: string | null) => {
        const sum = totals();
        const apis = (buckets.get(id) ?? [])
          .map(({ method, path, counts, source, id }) => {
            add(sum, counts);
            return { id, method, path, source, ...metrics(counts) };
          })
          .sort((a, b) => b.requests - a.requests);
        return { ...metrics(sum), apis };
      };
      return {
        ...endpoint,
        groups: groups.map((g) => ({ ...g, ...summarize(g.id) })),
        ungrouped: summarize(null),
      };
    }),
  );
}
export type Tree = Awaited<ReturnType<typeof hierarchy>>;
export function remember(state: Decisions, tree: Tree) {
  for (const endpoint of tree) {
    const d = (state.endpoints[endpoint.id] ??= { groups: [], choices: {} });
    d.groups = endpoint.groups.map(({ id, prefix, name }) => ({ id, prefix, name }));
    // Only the current day's pattern matches need a snapshot for pause.
    // Manual, AI and explicit exclusions are durable even after traffic stops.
    if (state.enabled) {
      for (const [id, choice] of Object.entries(d.choices)) {
        if (choice.source === "Pattern") delete d.choices[id];
      }
    }
    for (const group of endpoint.groups) {
      for (const api of group.apis) d.choices[api.id] = { groupId: group.id, source: api.source };
    }
  }
}
