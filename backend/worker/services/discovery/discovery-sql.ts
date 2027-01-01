import { z } from "zod";

import { DATASET, whereSql } from "../analytics-sql";
import type { Scope } from "../analytics-sql";
import { Amount, MetricRowSchema } from "../analytics/rows";

export const ROW_LIMIT = 5000;

/** Calls of one raw path through one gateway. */
export const DiscoveryRowSchema = MetricRowSchema.extend({
  endpoint: z.string(),
  gateway: z.string(),
  method: z.string(),
  path: z.string(),
  successes: Amount,
  /** Calls with a saved duration. */
  timed: Amount,
});
export type DiscoveryRow = z.infer<typeof DiscoveryRowSchema>;

/**
 * Calls of the last 24 hours per raw path: in total ("latest", with the time of the last call), or per hour.
 * Hours keep the start times of rules at the same resolution as the 24h APIs report.
 * Analytics Engine requires both IF branches for weighted milliseconds to be Double.
 * Every gateway log point has double1 in milliseconds, including zero for a fast call.
 */
export function discoverySql(scope: Scope, times: "latest" | "hourly"): string {
  const isHourly = times === "hourly";
  const bucket = isHourly ? "toStartOfInterval(timestamp, INTERVAL '1' HOUR)" : "max(timestamp)";
  return `SELECT blob2 AS endpoint, blob10 AS gateway, blob3 AS method, blob6 AS path, ${bucket} AS t,
    SUM(_sample_interval) AS requests,
    SUM(IF(double2 >= 200 AND double2 < 300, _sample_interval, 0)) AS successes,
    SUM(IF(double2 >= 400 AND double2 < 600, _sample_interval, 0)) AS errors,
    SUM(IF(double1 >= 0, _sample_interval * double1, 0.0)) AS duration_sum,
    SUM(IF(double1 >= 0, _sample_interval, 0)) AS timed
    FROM ${DATASET} ${whereSql(scope, "24h")}
    GROUP BY endpoint, gateway, method, path${isHourly ? ", t" : ""}
    ORDER BY requests DESC LIMIT ${ROW_LIMIT + 1} FORMAT JSON`;
}
