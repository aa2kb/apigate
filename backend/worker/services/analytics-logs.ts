import type { AnalyticsEnv } from "./analytics";
import { LogRowSchema, toLogEntry } from "./analytics-logs/to-log-entry";
import type { LogEntry } from "./analytics-logs/to-log-entry";
import type { AnalyticsRange, LogFilter, Scope } from "./analytics-sql";
import { logsSql } from "./analytics-sql/logs-sql";
import { seriesSql } from "./analytics-sql/series-sql";
import { fillBuckets } from "./analytics/fill-buckets";
import type { AnalyticsBucket } from "./analytics/fill-buckets";
import { queryRows } from "./analytics/query-rows";
import { MetricRowSchema } from "./analytics/rows";

export type RequestLogs = {
  range: AnalyticsRange;
  available: boolean;
  volume: AnalyticsBucket[];
  entries: LogEntry[];
};
const DEFAULT_ENTRIES = 200;

type LogQuery = {
  range: AnalyticsRange;
  filter: LogFilter;
  limit?: number | undefined;
  now?: number;
  fetcher?: typeof fetch;
};

/** Newest calls plus a volume histogram, both with the same filters. */
export async function getRequestLogs(
  env: AnalyticsEnv,
  scope: Scope,
  { range, filter, limit = DEFAULT_ENTRIES, now = Date.now(), fetcher }: LogQuery,
): Promise<RequestLogs> {
  const [entries, volume] = await Promise.all([
    queryRows(env, logsSql(scope, range, { filter, limit }), { row: LogRowSchema, fetcher }),
    queryRows(env, seriesSql(scope, range, { filter }), { row: MetricRowSchema, fetcher }),
  ]);
  return {
    range,
    available: entries.available,
    volume: fillBuckets({ range, now }, volume.rows),
    entries: entries.rows.map((row) => toLogEntry(row)),
  };
}
