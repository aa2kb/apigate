import type { Detail } from "../../schemas-identity";
import type { TrafficWindow } from "./traffic-window";

/** How many requests fell in one point of a trend, counted from the start of the window. */
export type TrendPoint = {
  readonly bucket: number;
  readonly count: number;
  readonly errors: number;
};

/** Spreads counted requests over every point of the window, also the empty ones. */
export function buildTrend(
  points: readonly TrendPoint[],
  { size, start, width }: Pick<TrafficWindow, "size" | "start" | "width">,
): Detail["trend"] {
  const trend = Array.from({ length: size }, (_, index) => ({
    at: start + width * index,
    count: 0,
    errors: 0,
  }));
  for (const point of points) {
    const target = trend[Math.min(size - 1, point.bucket)];
    if (!target) continue;
    target.count += point.count;
    target.errors += point.errors;
  }
  return trend;
}
