export type PathLatency = { p95: number; weight: number };

const QUANTILE = 0.95;

/** Weighted quantile of per-path p95s: the smallest p95 that covers 95% of the group's requests. Exact for a single path. */
export function groupP95(paths: PathLatency[]): number {
  const total = paths.reduce((sum, path) => sum + path.weight, 0);
  const sorted = paths.toSorted((one, other) => one.p95 - other.p95);
  let covered = 0;
  for (const path of sorted) {
    covered += path.weight;
    if (covered >= total * QUANTILE) return Math.round(path.p95);
  }
  return Math.round(sorted.at(-1)?.p95 ?? 0);
}
