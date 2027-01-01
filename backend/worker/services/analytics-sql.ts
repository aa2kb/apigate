import { defaultGatewayId, isId } from "../lib/ids";
import { DAY, HOUR } from "../lib/time";

/** Analytics Engine dataset written by the router; columns are listed in worker/gateway/request-log.ts. */
export const DATASET = "apigate_requests";

const HOUR_SECONDS = HOUR / 1000;
const DAY_SECONDS = DAY / 1000;

export const RANGE_KEYS = ["1h", "24h", "7d", "30d"] as const;
export type AnalyticsRange = (typeof RANGE_KEYS)[number];

type RangeSteps = { seconds: number; bucketSeconds: number; interval: string };
/** Selectable ranges. Analytics Engine keeps about three months; we show at most 30 days. */
export const RANGES: Readonly<Record<AnalyticsRange, RangeSteps>> = {
  "1h": { seconds: HOUR_SECONDS, bucketSeconds: 120, interval: "'2' MINUTE" },
  "24h": { seconds: DAY_SECONDS, bucketSeconds: HOUR_SECONDS, interval: "'1' HOUR" },
  "7d": { seconds: 7 * DAY_SECONDS, bucketSeconds: 6 * HOUR_SECONDS, interval: "'6' HOUR" },
  "30d": { seconds: 30 * DAY_SECONDS, bucketSeconds: DAY_SECONDS, interval: "'1' DAY" },
};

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

function scopeConditions(
  { teamId, gatewayId, integrationId }: Scope,
  range: AnalyticsRange,
): string[] {
  if (!isId("tm", teamId)) throw new Error("Invalid team id");
  const conditions = [
    `blob1 = '${teamId}'`,
    `timestamp > NOW() - INTERVAL '${RANGES[range].seconds}' SECOND`,
  ];
  if (integrationId) {
    if (!isId("in", integrationId)) throw new Error("Invalid integration id");
    conditions.unshift(`index1 = '${integrationId}'`);
  }
  if (gatewayId) {
    if (!isId("gw", gatewayId)) throw new Error("Invalid gateway id");
    const exact = `blob10 = '${gatewayId}'`;
    conditions.push(gatewayId === defaultGatewayId(teamId) ? `(${exact} OR blob10 = '')` : exact);
  }
  return conditions;
}

function filterConditions({ status, method, q: search }: LogFilter): string[] {
  const conditions: string[] = [];
  if (status) {
    if (!STATUS_CLASSES.includes(status)) throw new Error("Invalid status");
    const low = Number(status[0]) * 100;
    conditions.push(`double2 >= ${low} AND double2 < ${low + 100}`);
  }
  if (method) {
    if (!METHODS.includes(method)) throw new Error("Invalid method");
    conditions.push(`blob3 = '${method}'`);
  }
  if (search) {
    if (!PATH_SEARCH.test(search)) throw new Error("Invalid search");
    conditions.push(`blob6 LIKE '%${search}%'`);
  }
  return conditions;
}

/** WHERE clause for a scope, range and optional filters. Throws on anything unsafe to inline. */
export function whereSql(scope: Scope, range: AnalyticsRange, filter: LogFilter = {}): string {
  return `WHERE ${[...scopeConditions(scope, range), ...filterConditions(filter)].join(" AND ")}`;
}
