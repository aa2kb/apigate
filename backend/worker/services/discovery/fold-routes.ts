import { defaultGatewayId } from "../../lib/ids";
import { buildResolver, learnPositions, resolvePath } from "../../lib/path-groups";
import type { GroupRule } from "../../lib/path-groups";
import { HOUR } from "../../lib/time";
import { parseTime } from "../analytics/parse-time";
import type { DiscoveryRow } from "./discovery-sql";
import { NO_COUNTS, sumCounts } from "./sum-counts";
import type { Counts } from "./sum-counts";

export type CountedRoute = { method: string; path: string; counts: Counts };
/** Whose calls count, and the rules that fold their paths. */
export type RouteScope = {
  teamId: string;
  gatewayId?: string | undefined;
  rules: GroupRule[];
};

const endOfHour = (at: number): number => Math.floor(at / HOUR) * HOUR + HOUR - 1;

/** Folds the raw paths of an endpoint into routes. Calls through another gateway keep their route but count 0. */
export function foldRoutes(
  rows: DiscoveryRow[],
  { teamId, gatewayId, rules }: RouteScope,
): CountedRoute[] {
  const resolver = buildResolver(rules, learnPositions(rows.map((row) => row.path || "/")));
  const routes = new Map<string, CountedRoute>();
  for (const row of rows) {
    const { method } = row;
    const at = endOfHour(parseTime(row.t));
    const path = resolvePath(resolver, { method, path: row.path || "/", at }).template;
    const key = `${method} ${path}`;
    const counts = routes.get(key)?.counts ?? NO_COUNTS;
    const isCounted = !gatewayId || (row.gateway || defaultGatewayId(teamId)) === gatewayId;
    routes.set(key, { method, path, counts: isCounted ? sumCounts(counts, row) : counts });
  }
  return [...routes.values()];
}
