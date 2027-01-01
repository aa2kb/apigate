import { env } from "cloudflare:workers";

export type Analytics = { bindings: Cloudflare.Env; points: AnalyticsEngineDataPoint[] };

/** Bindings whose request log is kept in `points`. */
export function withAnalytics(): Analytics {
  const points: AnalyticsEngineDataPoint[] = [];
  const writeDataPoint = (point: AnalyticsEngineDataPoint): void => {
    points.push(point);
  };
  const bindings = Object.defineProperty({ ...env }, "GATEWAY_ANALYTICS", {
    value: { writeDataPoint },
    enumerable: true,
  });
  return { bindings, points };
}
