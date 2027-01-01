import { buildResolver, learnPositions, resolvePath } from "../lib/path-groups";
import type { GroupRule, Source } from "../lib/path-groups";
import { bucketStarts, parseTime, runSql } from "./analytics";
import type { AnalyticsEnv, MetricRow } from "./analytics";
import { apiStatsSql, RANGES, seriesSql } from "./analytics-sql";
import type { AnalyticsRange, Scope } from "./analytics-sql";

/** One route = HTTP method + path (query string excluded), with IDs and groups folded in (docs/path-groups.md). */
export type ApiStat = {
  method: string;
  path: string;
  source: Source;
  groupId: string | null;
  groupName: string | null;
  requests: number;
  errors: number;
  errorRate: number;
  avgMs: number;
  p95Ms: number;
  lastSeenAt: number;
  /** Requests per bucket, oldest first. */
  series: number[];
};
export type ApiStats = {
  range: AnalyticsRange;
  available: boolean;
  truncated: boolean;
  starts: number[];
  apis: ApiStat[];
};

export type StatRow = MetricRow & {
  method: string;
  path: string;
  p95: number | string;
  last_seen: string;
};
export type SeriesRow = MetricRow & { method: string; path: string };

/** Distinct raw paths and series rows read per request; beyond this the list shows the busiest and says so. */
export const STAT_ROW_LIMIT = 5000;
export const SERIES_ROW_LIMIT = 20_000;

const apiKey = (r: { method: string; path: string }) => `${r.method} ${r.path || "/"}`;

type Group = {
  method: string;
  template: string;
  source: Source;
  groupId: string | null;
  groupName: string | null;
  requests: number;
  errors: number;
  duration: number;
  lastSeen: number;
  series: number[];
  /** p95 of each raw path in the group, weighted by its requests. */
  p95s: Map<string, { p95: number; weight: number }>;
};

/** Weighted quantile of per-path p95s: the smallest p95 that covers 95% of the group's requests. Exact for a single path. */
function groupP95(parts: { p95: number; weight: number }[]): number {
  const total = parts.reduce((n, p) => n + p.weight, 0);
  const sorted = [...parts].sort((a, b) => a.p95 - b.p95);
  let cumulative = 0;
  for (const p of sorted) {
    cumulative += p.weight;
    if (cumulative >= total * 0.95) return Math.round(p.p95);
  }
  return Math.round(sorted.at(-1)?.p95 ?? 0);
}

/** Folds per-path totals and series into routes: explicit rules, then learned positions, then formats. */
export function toApiStats(
  range: AnalyticsRange,
  stats: StatRow[],
  series: SeriesRow[],
  now: number,
  available = true,
  rules: GroupRule[] = [],
  truncated = false,
): ApiStats {
  const starts = bucketStarts(range, now);
  const stepMs = RANGES[range].bucketSeconds * 1000;
  const indexOf = new Map(starts.map((s, i) => [s, i]));
  const resolver = buildResolver(rules, learnPositions(stats.map((r) => r.path || "/")));
  const seriesByApi = new Map<string, SeriesRow[]>();
  for (const r of series) {
    const k = apiKey(r);
    const list = seriesByApi.get(k);
    if (list) list.push(r);
    else seriesByApi.set(k, [r]);
  }

  const groups = new Map<string, Group>();
  const groupFor = (method: string, path: string, at: number | undefined) => {
    const res = resolvePath(resolver, method, path, at);
    const key = `${method} ${res.template}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        method,
        template: res.template,
        source: res.source,
        groupId: res.ruleId ?? null,
        groupName: res.name ?? null,
        requests: 0,
        errors: 0,
        duration: 0,
        lastSeen: 0,
        series: starts.map(() => 0),
        p95s: new Map(),
      };
      groups.set(key, g);
    }
    return g;
  };
  const addP95 = (g: Group, path: string, p95: number, weight: number) => {
    const prev = g.p95s.get(path);
    if (prev) prev.weight += weight;
    else g.p95s.set(path, { p95, weight });
  };

  for (const stat of stats) {
    const path = stat.path || "/";
    const rows = seriesByApi.get(apiKey(stat));
    const p95 = Number(stat.p95);
    const lastSeen = parseTime(stat.last_seen);
    if (!rows?.length) {
      // No series rows (rows were cut off): count the totals under the route the path has now.
      const g = groupFor(stat.method, path, undefined);
      const requests = Number(stat.requests);
      g.requests += requests;
      g.errors += Number(stat.errors);
      g.duration += Number(stat.duration_sum);
      g.lastSeen = Math.max(g.lastSeen, lastSeen);
      addP95(g, path, p95, requests);
      continue;
    }
    let newest: Group | null = null;
    let newestAt = -1;
    for (const r of rows) {
      const t = parseTime(r.t);
      const g = groupFor(stat.method, path, t + stepMs - 1);
      const requests = Number(r.requests);
      g.requests += requests;
      g.errors += Number(r.errors);
      g.duration += Number(r.duration_sum);
      const i = indexOf.get(t);
      if (i !== undefined) g.series[i] = (g.series[i] ?? 0) + requests;
      addP95(g, path, p95, requests);
      if (t > newestAt) {
        newestAt = t;
        newest = g;
      }
    }
    if (newest) newest.lastSeen = Math.max(newest.lastSeen, lastSeen);
  }

  const apis = [...groups.values()]
    .map((g) => ({
      method: g.method,
      path: g.template,
      source: g.source,
      groupId: g.groupId,
      groupName: g.groupName,
      requests: g.requests,
      errors: g.errors,
      errorRate: g.requests ? Math.round((g.errors / g.requests) * 1000) / 10 : 0,
      avgMs: g.requests ? Math.round(g.duration / g.requests) : 0,
      p95Ms: groupP95([...g.p95s.values()]),
      lastSeenAt: g.lastSeen,
      series: g.series,
    }))
    .sort((a, b) => b.requests - a.requests);
  return { range, available, truncated, starts, apis };
}

export async function apiStats(
  env: AnalyticsEnv,
  scope: Scope,
  range: AnalyticsRange,
  rules: GroupRule[] = [],
  now = Date.now(),
  fetcher: typeof fetch = fetch,
): Promise<ApiStats> {
  const [stats, series] = await Promise.all([
    runSql<StatRow>(env, apiStatsSql(scope, range, STAT_ROW_LIMIT), fetcher),
    runSql<SeriesRow>(env, seriesSql(scope, range, "api", {}, SERIES_ROW_LIMIT), fetcher),
  ]);
  const truncated = stats.rows.length >= STAT_ROW_LIMIT || series.rows.length >= SERIES_ROW_LIMIT;
  return toApiStats(range, stats.rows, series.rows, now, stats.available, rules, truncated);
}
