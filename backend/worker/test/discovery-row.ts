import type { DiscoveryRow } from "../services/discovery/discovery-sql";

/** Ten calls of a path: 8 succeeded, 1 failed and 1 was redirected. */
export function discoveryRow(path: string, extra: Partial<DiscoveryRow> = {}): DiscoveryRow {
  return {
    path,
    method: "GET",
    endpoint: "a",
    gateway: "",
    t: "2026-12-17 01:00:00",
    requests: 10,
    successes: 8,
    errors: 1,
    timed: 8,
    duration_sum: 800,
    ...extra,
  };
}
