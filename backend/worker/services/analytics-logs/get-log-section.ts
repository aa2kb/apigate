import type { AnalyticsEnv } from "../analytics";
import type { RequestLogs } from "../analytics-logs";
import type { AnalyticsRange, LogFilter, Scope } from "../analytics-sql";
import { logsSql } from "../analytics-sql/logs-sql";
import { seriesSql } from "../analytics-sql/series-sql";
import { fillBuckets } from "../analytics/fill-buckets";
import { queryRows } from "../analytics/query-rows";
import { MetricRowSchema } from "../analytics/rows";
import { LogRowSchema, toLogEntry } from "./to-log-entry";

const DEFAULT_ENTRIES = 25;

type LogSection = Pick<RequestLogs, "range" | "available"> &
  Partial<Pick<RequestLogs, "entries" | "volume">>;
type SectionQuery = {
  section: "entries" | "volume";
  range: AnalyticsRange;
  filter: LogFilter;
  limit?: number | undefined;
};

/** One part of the request log, so a screen can load each part on its own. */
export async function getLogSection(
  env: AnalyticsEnv,
  scope: Scope,
  { section, range, filter, limit = DEFAULT_ENTRIES }: SectionQuery,
): Promise<LogSection> {
  if (section === "entries") {
    const sql = logsSql(scope, range, { filter, limit });
    const { available, rows } = await queryRows(env, sql, { row: LogRowSchema });
    return { range, available, entries: rows.map((row) => toLogEntry(row)) };
  }
  const sql = seriesSql(scope, range, { filter });
  const { available, rows } = await queryRows(env, sql, { row: MetricRowSchema });
  return { range, available, volume: fillBuckets({ range, now: Date.now() }, rows) };
}
