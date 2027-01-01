import type { DiscoveryRow } from "./discovery-sql";

export type Counts = Record<"requests" | "successes" | "errors" | "duration_sum" | "timed", number>;

export const NO_COUNTS: Readonly<Counts> = {
  requests: 0,
  successes: 0,
  errors: 0,
  duration_sum: 0,
  timed: 0,
};

/** Adds the calls of a row to the counts so far. */
export function sumCounts(counts: Counts, row: Pick<DiscoveryRow, keyof Counts>): Counts {
  return {
    requests: counts.requests + Number(row.requests),
    successes: counts.successes + Number(row.successes),
    errors: counts.errors + Number(row.errors),
    duration_sum: counts.duration_sum + Number(row.duration_sum),
    timed: counts.timed + Number(row.timed),
  };
}
