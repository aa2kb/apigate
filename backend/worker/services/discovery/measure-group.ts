import type { Choice } from "../../../db/schema";
import type { CountedRoute } from "./fold-routes";
import { NO_COUNTS, sumCounts } from "./sum-counts";
import { toMetrics } from "./to-metrics";
import type { GroupMetrics } from "./tree";

export type AssignedRoute = CountedRoute & Choice & { id: string };

/** Metrics of a group and of each of its routes, busiest first. */
export function measureGroup(routes: AssignedRoute[]): GroupMetrics {
  let sum = NO_COUNTS;
  for (const { counts } of routes) sum = sumCounts(sum, counts);
  const apis = routes.map(({ id, method, path, source, counts }) => ({
    id,
    method,
    path,
    source,
    ...toMetrics(counts),
  }));
  return { ...toMetrics(sum), apis: apis.toSorted((one, other) => other.requests - one.requests) };
}
