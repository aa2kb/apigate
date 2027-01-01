import { buildResolver, learnPositions, resolvePath } from "../../lib/path-groups";
import type { GroupRule } from "../../lib/path-groups";
import { RANGES } from "../analytics-sql";
import { bucketStarts } from "../analytics/bucket-starts";
import type { Period } from "../analytics/fill-buckets";
import { groupBy } from "../analytics/group-by";
import type { SeriesRow, StatRow } from "./rows";
import { toPathCalls } from "./to-path-calls";
import type { PathCalls } from "./to-path-calls";
import { toRouteStat } from "./to-route-stat";
import type { RouteCalls, RouteStat } from "./to-route-stat";

const rawKey = (row: { method: string; path: string }): string =>
  `${row.method} ${row.path || "/"}`;

/** Folds per-path totals and series into routes: explicit rules, then learned positions, then formats. */
export function toApiStats(
  { range, now }: Period,
  { stats, series }: { stats: StatRow[]; series: SeriesRow[] },
  rules: GroupRule[],
): { starts: number[]; apis: RouteStat[] } {
  const starts = bucketStarts(range, now);
  const lastMs = RANGES[range].bucketSeconds * 1000 - 1;
  const resolver = buildResolver(rules, learnPositions(stats.map((row) => row.path || "/")));
  const findRoute = (calls: PathCalls): RouteCalls => {
    const at = calls.start === undefined ? undefined : calls.start + lastMs;
    return {
      ...calls,
      route: resolvePath(resolver, { method: calls.method, path: calls.path, at }),
    };
  };
  const seriesByPath = groupBy(series, rawKey);
  const calls = stats
    .flatMap((stat) => toPathCalls(stat, seriesByPath.get(rawKey(stat)) ?? []))
    .map((pathCalls) => findRoute(pathCalls));
  const routes = groupBy(calls, ({ method, route }) => `${method} ${route.template}`);
  const apis = [...routes.values()].flatMap((list) =>
    list[0] === undefined ? [] : [toRouteStat(list[0], list, starts)],
  );
  return { starts, apis: apis.toSorted((one, other) => other.requests - one.requests) };
}
