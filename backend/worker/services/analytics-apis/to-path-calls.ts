import { parseTime } from "../analytics/parse-time";
import type { TotalsRow } from "../analytics/rows";
import type { SeriesRow, StatRow } from "./rows";

/** Calls of one raw path: of one time bucket, or of the whole range when `start` is missing. */
export type PathCalls = {
  method: string;
  path: string;
  p95: number;
  requests: number;
  errors: number;
  duration: number;
  /** When the bucket starts. */
  start: number | undefined;
  /** Time of the last call, 0 when it was in another bucket. */
  lastSeen: number;
};

const toCounts = (row: TotalsRow): Pick<PathCalls, "requests" | "errors" | "duration"> => ({
  requests: Number(row.requests),
  errors: Number(row.errors),
  duration: Number(row.duration_sum),
});

/** Splits the totals of a path by time bucket. Without series rows (they were cut off) it keeps one total. */
export function toPathCalls(stat: StatRow, series: SeriesRow[]): PathCalls[] {
  const api = { method: stat.method, path: stat.path || "/", p95: Number(stat.p95) };
  const lastSeen = parseTime(stat.last_seen);
  if (series.length === 0) return [{ ...api, ...toCounts(stat), start: undefined, lastSeen }];
  const newest = Math.max(...series.map((row) => parseTime(row.t)));
  return series.map((row) => {
    const start = parseTime(row.t);
    return { ...api, ...toCounts(row), start, lastSeen: start === newest ? lastSeen : 0 };
  });
}
