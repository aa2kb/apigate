import { z } from "zod";

import { Amount, MetricRowSchema, TotalsRowSchema } from "../analytics/rows";

const Route = { method: z.string(), path: z.string() };

/** Totals of one raw path. */
export const StatRowSchema = TotalsRowSchema.extend({
  ...Route,
  p95: Amount,
  last_seen: z.string(),
});
export type StatRow = z.infer<typeof StatRowSchema>;

/** Totals of one raw path in one time bucket. */
export const SeriesRowSchema = MetricRowSchema.extend(Route);
export type SeriesRow = z.infer<typeof SeriesRowSchema>;

/** Distinct raw paths and series rows read per request; beyond this the list shows the busiest and says so. */
export const STAT_ROW_LIMIT = 5000;
export const SERIES_ROW_LIMIT = 20_000;
