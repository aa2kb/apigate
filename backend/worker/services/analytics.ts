import { defaultGatewayId } from "../lib/ids";
import { RANGES, seriesSql } from "./analytics-sql";
import type { AnalyticsRange, Scope } from "./analytics-sql";

export type { AnalyticsRange } from "./analytics-sql";

export type AnalyticsEnv = { CF_ACCOUNT_ID?: string; CF_ANALYTICS_TOKEN?: string };
export type AnalyticsBucket = { start: number; requests: number; errors: number; avgMs: number };
export type AnalyticsTotals = {
  requests: number;
  errors: number;
  avgMs: number;
  successRate: number;
};
export type IntegrationAnalytics = {
  range: AnalyticsRange;
  available: boolean;
  buckets: AnalyticsBucket[];
  totals: AnalyticsTotals;
};
export type TeamAnalytics = IntegrationAnalytics & {
  integrations: { integrationId: string; requests: number[]; total: number }[];
};

export type MetricRow = {
  t: string;
  requests: number | string;
  errors: number | string;
  duration_sum: number | string;
};
type IntegrationRow = MetricRow & { gateway_id?: string; integration_id: string };
type Fetcher = typeof fetch;

/** Runs SQL on the Analytics Engine SQL API. Without credentials (local dev) it returns no rows and `available: false`. */
export async function runSql<T>(
  env: AnalyticsEnv,
  sql: string,
  fetcher: Fetcher = fetch,
): Promise<{ available: boolean; rows: T[] }> {
  if (!env.CF_ACCOUNT_ID || !env.CF_ANALYTICS_TOKEN) return { available: false, rows: [] };
  const res = await fetcher(
    `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, "Content-Type": "text/plain" },
      body: sql,
    },
  );
  if (!res.ok) throw new Error(`Analytics query failed with ${res.status}`);
  const body = (await res.json()) as { data?: T[] };
  return { available: true, rows: body.data ?? [] };
}

/** Analytics Engine returns "YYYY-MM-DD hh:mm:ss" in UTC. */
export function parseTime(t: string): number {
  return Date.parse(`${t.replace(" ", "T")}Z`);
}

/** Bucket start times (ms) covering the range up to `now`, oldest first. */
export function bucketStarts(range: AnalyticsRange, now: number): number[] {
  const { seconds, bucketSeconds } = RANGES[range];
  const step = bucketSeconds * 1000;
  const last = Math.floor(now / step) * step;
  const count = Math.round(seconds / bucketSeconds);
  return Array.from({ length: count }, (_, i) => last - (count - 1 - i) * step);
}

/** Sums rows into every bucket of the range (zero when there was no traffic). */
export function fillBuckets(
  range: AnalyticsRange,
  rows: MetricRow[],
  now: number,
): AnalyticsBucket[] {
  const sums = new Map<number, { requests: number; errors: number; duration: number }>();
  for (const r of rows) {
    const at = parseTime(r.t);
    const s = sums.get(at) ?? { requests: 0, errors: 0, duration: 0 };
    s.requests += Number(r.requests);
    s.errors += Number(r.errors);
    s.duration += Number(r.duration_sum);
    sums.set(at, s);
  }
  return bucketStarts(range, now).map((start) => {
    const s = sums.get(start) ?? { requests: 0, errors: 0, duration: 0 };
    return {
      start,
      requests: s.requests,
      errors: s.errors,
      avgMs: s.requests ? Math.round(s.duration / s.requests) : 0,
    };
  });
}

/** Totals over buckets. */
export function totalsOf(buckets: AnalyticsBucket[]): AnalyticsTotals {
  const requests = buckets.reduce((n, b) => n + b.requests, 0);
  const errors = buckets.reduce((n, b) => n + b.errors, 0);
  const duration = buckets.reduce((n, b) => n + b.avgMs * b.requests, 0);
  return {
    requests,
    errors,
    avgMs: requests ? Math.round(duration / requests) : 0,
    successRate: requests ? Math.round(((requests - errors) / requests) * 1000) / 10 : 100,
  };
}

/** Traffic for a team or one integration. */
export function toAnalytics(
  range: AnalyticsRange,
  rows: MetricRow[],
  now: number,
  available = true,
): IntegrationAnalytics {
  const buckets = fillBuckets(range, rows, now);
  return { range, available, buckets, totals: totalsOf(buckets) };
}

export async function trafficAnalytics(
  env: AnalyticsEnv,
  scope: Scope,
  range: AnalyticsRange,
  now = Date.now(),
  fetcher: Fetcher = fetch,
): Promise<IntegrationAnalytics> {
  const { available, rows } = await runSql<MetricRow>(env, seriesSql(scope, range), fetcher);
  return toAnalytics(range, rows, now, available);
}

/** Team traffic plus a request series per integration (for sparklines). */
export function toTeamAnalytics(
  range: AnalyticsRange,
  rows: IntegrationRow[],
  now: number,
  available = true,
): TeamAnalytics {
  const groups = new Map<string, IntegrationRow[]>();
  for (const r of rows) groups.set(r.integration_id, [...(groups.get(r.integration_id) ?? []), r]);
  const integrations = [...groups].map(([integrationId, list]) => {
    const requests = fillBuckets(range, list, now).map((b) => b.requests);
    return { integrationId, requests, total: requests.reduce((a, b) => a + b, 0) };
  });
  return {
    ...toAnalytics(range, rows, now, available),
    integrations: integrations.sort((a, b) => b.total - a.total),
  };
}

export async function teamAnalytics(
  env: AnalyticsEnv,
  teamId: string,
  range: AnalyticsRange,
  now = Date.now(),
  fetcher: Fetcher = fetch,
  gatewayId?: string,
  group: "serving" | "gateway" = "serving",
) {
  const { available, rows } = await runSql<IntegrationRow>(
    env,
    seriesSql({ teamId, gatewayId }, range, group),
    fetcher,
  );
  const groups = new Map<string, IntegrationRow[]>();
  for (const row of rows) {
    const id = row.gateway_id || defaultGatewayId(teamId);
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  }
  const gateways = [...groups].map(([id, list]) => {
    const requests = fillBuckets(range, list, now).map((b) => b.requests);
    return { gatewayId: id, requests, total: requests.reduce((a, b) => a + b, 0) };
  });
  return {
    ...(group === "gateway"
      ? { ...toAnalytics(range, rows, now, available), integrations: [] }
      : toTeamAnalytics(range, rows, now, available)),
    gateways,
  };
}

export async function teamSection(
  env: AnalyticsEnv,
  scope: Scope,
  range: AnalyticsRange,
  section: "totals" | "buckets" | "integrations" | "gateways",
) {
  if (section === "gateways") {
    const { available, gateways, buckets } = await teamAnalytics(
      env,
      scope.teamId,
      range,
      Date.now(),
      fetch,
      scope.gatewayId,
      "gateway",
    );
    return { range, available, gateways, buckets };
  }
  if (section === "integrations") {
    const { available, rows } = await runSql<IntegrationRow>(
      env,
      seriesSql(scope, range, "integration"),
    );
    return {
      range,
      available,
      integrations: toTeamAnalytics(range, rows, Date.now(), available).integrations,
    };
  }
  const data = await trafficAnalytics(env, scope, range);
  return section === "totals"
    ? { range, available: data.available, totals: data.totals }
    : { range, available: data.available, buckets: data.buckets };
}
