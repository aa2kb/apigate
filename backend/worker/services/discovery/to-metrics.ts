import type { Counts } from "./sum-counts";
import type { Metrics } from "./tree";

/** A percentage in steps of 0.01. */
const STEPS = 10_000;
const STEPS_PER_PERCENT = 100;

/** Rates and the average duration of some calls. */
export function toMetrics({ requests, successes, errors, duration_sum, timed }: Counts): Metrics {
  const rateOf = (calls: number): number | null =>
    requests ? Math.round((STEPS * calls) / requests) / STEPS_PER_PERCENT : null;
  return {
    requests,
    successRate: rateOf(successes),
    errorRate: rateOf(errors),
    avgMs: timed ? Math.round(duration_sum / timed) : null,
  };
}
