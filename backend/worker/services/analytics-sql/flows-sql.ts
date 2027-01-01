import { DATASET, whereSql } from "../analytics-sql";
import type { AnalyticsRange, Scope } from "../analytics-sql";
import { METRIC_COLUMNS } from "./metric-columns";

const MAX_FLOWS = 500;

/** Totals per caller (gateway key, "" = no valid key) and endpoint: the edges of the network map. */
export function flowsSql(scope: Scope, range: AnalyticsRange): string {
  const select = ["blob5 AS key_id", "blob2 AS integration_id", ...METRIC_COLUMNS];
  return `SELECT ${select.join(", ")} FROM ${DATASET} ${whereSql(scope, range)} GROUP BY key_id, integration_id ORDER BY requests DESC LIMIT ${MAX_FLOWS} FORMAT JSON`;
}
