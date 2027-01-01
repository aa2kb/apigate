import { fillBuckets, parseTime, runSql } from "./analytics";
import type { AnalyticsBucket, AnalyticsEnv, MetricRow } from "./analytics";
import { logsSql, seriesSql } from "./analytics-sql";
import type { AnalyticsRange, LogFilter, Scope } from "./analytics-sql";

export type LogEntry = {
  at: number;
  integrationId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  keyId: string | null;
  requestId: string | null;
  /** Gateway error code when the gateway answered itself. */
  code: string | null;
  /** Calls this row stands for: Analytics Engine samples adaptively and can keep one row for several calls (docs/streaming.md). */
  calls: number;
};
export type RequestLogs = {
  range: AnalyticsRange;
  available: boolean;
  volume: AnalyticsBucket[];
  entries: LogEntry[];
};

type LogRow = {
  timestamp: string;
  integration_id: string;
  method: string;
  path: string;
  status: number | string;
  duration_ms: number | string;
  key_id: string;
  request_id: string;
  code: string;
  calls?: number | string | undefined;
};

export function toLogEntry(r: LogRow): LogEntry {
  return {
    at: parseTime(r.timestamp),
    integrationId: r.integration_id,
    method: r.method,
    path: r.path || "/",
    status: Number(r.status),
    durationMs: Math.round(Number(r.duration_ms)),
    keyId: r.key_id || null,
    requestId: r.request_id || null,
    code: r.code || null,
    calls: Math.max(1, Math.round(Number(r.calls)) || 1),
  };
}

export async function logSection(
  env: AnalyticsEnv,
  scope: Scope,
  range: AnalyticsRange,
  filter: LogFilter,
  section: "entries" | "volume",
  limit = 25,
) {
  if (section === "entries") {
    const { available, rows } = await runSql<LogRow>(env, logsSql(scope, range, filter, limit));
    return { range, available, entries: rows.map(toLogEntry) };
  }
  const { available, rows } = await runSql<MetricRow>(env, seriesSql(scope, range, "none", filter));
  return { range, available, volume: fillBuckets(range, rows, Date.now()) };
}

/** Newest calls plus a volume histogram, both with the same filters. */
export async function requestLogs(
  env: AnalyticsEnv,
  scope: Scope,
  range: AnalyticsRange,
  filter: LogFilter,
  limit = 200,
  now = Date.now(),
  fetcher: typeof fetch = fetch,
): Promise<RequestLogs> {
  const [entries, volume] = await Promise.all([
    runSql<LogRow>(env, logsSql(scope, range, filter, limit), fetcher),
    runSql<MetricRow>(env, seriesSql(scope, range, "none", filter), fetcher),
  ]);
  return {
    range,
    available: entries.available,
    volume: fillBuckets(range, volume.rows, now),
    entries: entries.rows.map(toLogEntry),
  };
}
