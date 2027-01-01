import { z } from "zod";

/** Analytics Engine sends large counts as text, and null for a value it can't work out. */
export const Amount = z.union([z.number(), z.string()]).nullable();

export const TotalsRowSchema = z.object({ requests: Amount, errors: Amount, duration_sum: Amount });
export type TotalsRow = z.infer<typeof TotalsRowSchema>;

/** Totals of one time bucket, which starts at `t`. */
export const MetricRowSchema = TotalsRowSchema.extend({ t: z.string() });
export type MetricRow = z.infer<typeof MetricRowSchema>;

export const IntegrationRowSchema = MetricRowSchema.extend({
  integration_id: z.string(),
  gateway_id: z.string().optional(),
});
export type IntegrationRow = z.infer<typeof IntegrationRowSchema>;

export const GatewayRowSchema = MetricRowSchema.extend({ gateway_id: z.string() });
