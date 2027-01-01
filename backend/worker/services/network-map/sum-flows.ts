import { z } from "zod";

import { TotalsRowSchema } from "../analytics/rows";

/** Traffic from one caller to one endpoint. */
export const FlowRowSchema = TotalsRowSchema.extend({
  key_id: z.string(),
  integration_id: z.string(),
});
export type FlowRow = z.infer<typeof FlowRowSchema>;
export type Traffic = { requests: number; errors: number; avgMs: number };

/** Traffic of several flows together. */
export function sumFlows(rows: FlowRow[]): Traffic {
  const requests = rows.reduce((sum, row) => sum + Number(row.requests), 0);
  const errors = rows.reduce((sum, row) => sum + Number(row.errors), 0);
  const duration = rows.reduce((sum, row) => sum + Number(row.duration_sum), 0);
  return { requests, errors, avgMs: requests ? Math.round(duration / requests) : 0 };
}
