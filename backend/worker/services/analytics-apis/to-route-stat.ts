import type { Source } from "../../lib/path-groups/model";
import type { Resolution } from "../../lib/path-groups/resolve-path";
import { percentOf } from "../analytics/percent-of";
import { groupP95 } from "./group-p95";
import type { PathLatency } from "./group-p95";
import type { PathCalls } from "./to-path-calls";

/** One route = HTTP method + path (query string excluded), with IDs and groups folded in (docs/path-groups.md). */
export type RouteStat = {
  method: string;
  path: string;
  source: Source;
  groupId: string | null;
  groupName: string | null;
  requests: number;
  errors: number;
  errorRate: number;
  avgMs: number;
  p95Ms: number;
  lastSeenAt: number;
  /** Requests per bucket, oldest first. */
  series: number[];
};
export type RouteCalls = PathCalls & { route: Resolution };

/** p95 of each raw path, weighted by its requests. */
function pathLatencies(calls: PathCalls[]): PathLatency[] {
  const latencies = new Map<string, PathLatency>();
  for (const { path, p95, requests } of calls) {
    const known = latencies.get(path) ?? { p95, weight: 0 };
    latencies.set(path, { p95: known.p95, weight: known.weight + requests });
  }
  return [...latencies.values()];
}

function requestsPerBucket(calls: PathCalls[], starts: number[]): number[] {
  const sums = new Map(starts.map((start) => [start, 0]));
  for (const { start, requests } of calls) {
    const sum = start === undefined ? undefined : sums.get(start);
    if (start !== undefined && sum !== undefined) sums.set(start, sum + requests);
  }
  return [...sums.values()];
}

/** Adds up the calls of one route. `starts` are the buckets of its series. */
export function toRouteStat(
  { method, route }: Pick<RouteCalls, "method" | "route">,
  calls: PathCalls[],
  starts: number[],
): RouteStat {
  const requests = calls.reduce((sum, call) => sum + call.requests, 0);
  const errors = calls.reduce((sum, call) => sum + call.errors, 0);
  const duration = calls.reduce((sum, call) => sum + call.duration, 0);
  return {
    method,
    path: route.template,
    source: route.source,
    groupId: route.ruleId ?? null,
    groupName: route.name ?? null,
    requests,
    errors,
    errorRate: percentOf(errors, requests),
    avgMs: requests ? Math.round(duration / requests) : 0,
    p95Ms: groupP95(pathLatencies(calls)),
    lastSeenAt: Math.max(0, ...calls.map((call) => call.lastSeen)),
    series: requestsPerBucket(calls, starts),
  };
}
