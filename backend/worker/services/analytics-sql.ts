import { defaultGatewayId, isId } from "../lib/ids";

/** Analytics Engine dataset written by the router; columns are listed in worker/gateway/request-log.ts. */
export const DATASET = "apigate_requests";

/** Selectable ranges. Analytics Engine keeps about three months; we show at most 30 days. */
export const RANGES = {
  "1h": { seconds: 3600, bucketSeconds: 120, interval: "'2' MINUTE" },
  "24h": { seconds: 24 * 3600, bucketSeconds: 3600, interval: "'1' HOUR" },
  "7d": { seconds: 7 * 86_400, bucketSeconds: 6 * 3600, interval: "'6' HOUR" },
  "30d": { seconds: 30 * 86_400, bucketSeconds: 86_400, interval: "'1' DAY" },
} as const;
export type AnalyticsRange = keyof typeof RANGES;
export const RANGE_KEYS = Object.keys(RANGES) as [AnalyticsRange, ...AnalyticsRange[]];

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
export type HttpMethod = (typeof METHODS)[number];
export const STATUS_CLASSES = ["2xx", "3xx", "4xx", "5xx"] as const;
export type StatusClass = (typeof STATUS_CLASSES)[number];

/** Which calls: a team, optionally one integration. */
export type Scope = {
  teamId: string;
  gatewayId?: string | undefined;
  integrationId?: string | null | undefined;
};
export type LogFilter = {
  status?: StatusClass | undefined;
  method?: HttpMethod | undefined;
  q?: string | undefined;
};

/** Characters allowed in a path search; everything inlined into SQL is validated. */
export const PATH_SEARCH = /^[A-Za-z0-9/_\-.~:@{}]{0,200}$/;

/** WHERE clause for a scope, range and optional filters. Throws on anything unsafe to inline. */
export function whereSql(scope: Scope, range: AnalyticsRange, filter: LogFilter = {}): string {
  if (!isId("tm", scope.teamId)) throw new Error("Invalid team id");
  const parts = [
    `blob1 = '${scope.teamId}'`,
    `timestamp > NOW() - INTERVAL '${RANGES[range].seconds}' SECOND`,
  ];
  if (scope.integrationId) {
    if (!isId("in", scope.integrationId)) throw new Error("Invalid integration id");
    parts.unshift(`index1 = '${scope.integrationId}'`);
  }
  if (scope.gatewayId) {
    if (!isId("gw", scope.gatewayId)) throw new Error("Invalid gateway id");
    const exact = `blob10 = '${scope.gatewayId}'`;
    parts.push(
      scope.gatewayId === defaultGatewayId(scope.teamId) ? `(${exact} OR blob10 = '')` : exact,
    );
  }
  if (filter.status) {
    if (!STATUS_CLASSES.includes(filter.status)) throw new Error("Invalid status");
    const low = Number(filter.status[0]) * 100;
    parts.push(`double2 >= ${low} AND double2 < ${low + 100}`);
  }
  if (filter.method) {
    if (!METHODS.includes(filter.method)) throw new Error("Invalid method");
    parts.push(`blob3 = '${filter.method}'`);
  }
  if (filter.q) {
    if (!PATH_SEARCH.test(filter.q)) throw new Error("Invalid search");
    parts.push(`blob6 LIKE '%${filter.q}%'`);
  }
  return `WHERE ${parts.join(" AND ")}`;
}

const METRICS = [
  "SUM(_sample_interval) AS requests",
  "SUM(IF(double2 >= 400, _sample_interval, 0)) AS errors",
  "SUM(_sample_interval * double1) AS duration_sum",
];

const GROUPS = {
  none: [],
  gateway: ["blob10 AS gateway_id"],
  serving: ["blob2 AS integration_id", "blob10 AS gateway_id"],
  integration: ["blob2 AS integration_id"],
  api: ["blob3 AS method", "blob6 AS path"],
} as const;
export type SeriesGroup = keyof typeof GROUPS;

const alias = (column: string) => column.split(" AS ")[1];

/** Requests, errors and duration per time bucket, optionally split by integration or API. */
export function seriesSql(
  scope: Scope,
  range: AnalyticsRange,
  by: SeriesGroup = "none",
  filter: LogFilter = {},
  limit?: number,
): string {
  const keys: readonly string[] = GROUPS[by];
  const select = [
    `toStartOfInterval(timestamp, INTERVAL ${RANGES[range].interval}) AS t`,
    ...keys,
    ...METRICS,
  ];
  return `SELECT ${select.join(", ")} FROM ${DATASET} ${whereSql(scope, range, filter)} GROUP BY ${["t", ...keys.map(alias)].join(", ")} ORDER BY t${limit ? ` LIMIT ${Math.trunc(limit)}` : ""} FORMAT JSON`;
}

/** One row per API (method + path, no query string) with totals, p95 latency and last call. */
export function apiStatsSql(scope: Scope, range: AnalyticsRange, limit = 200): string {
  const select = [
    ...GROUPS.api,
    ...METRICS,
    "quantileExactWeighted(0.95)(double1, _sample_interval) AS p95",
    "max(timestamp) AS last_seen",
  ];
  return `SELECT ${select.join(", ")} FROM ${DATASET} ${whereSql(scope, range)} GROUP BY method, path ORDER BY requests DESC LIMIT ${Math.trunc(limit)} FORMAT JSON`;
}

/** Totals per caller (gateway key, "" = no valid key) and endpoint: the edges of the network map. */
export function flowsSql(scope: Scope, range: AnalyticsRange, limit = 500): string {
  const select = ["blob5 AS key_id", "blob2 AS integration_id", ...METRICS];
  return `SELECT ${select.join(", ")} FROM ${DATASET} ${whereSql(scope, range)} GROUP BY key_id, integration_id ORDER BY requests DESC LIMIT ${Math.trunc(limit)} FORMAT JSON`;
}

/** Newest calls first. */
export function logsSql(
  scope: Scope,
  range: AnalyticsRange,
  filter: LogFilter,
  limit = 200,
): string {
  const select = [
    "timestamp",
    "blob2 AS integration_id",
    "blob3 AS method",
    "blob6 AS path",
    "double2 AS status",
    "double1 AS duration_ms",
    "blob5 AS key_id",
    "blob7 AS request_id",
    "blob8 AS code",
    "_sample_interval AS calls",
  ];
  return `SELECT ${select.join(", ")} FROM ${DATASET} ${whereSql(scope, range, filter)} ORDER BY timestamp DESC LIMIT ${Math.trunc(limit)} FORMAT JSON`;
}
