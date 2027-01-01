import { z } from "zod";

import { parseTime } from "../analytics/parse-time";
import { Amount } from "../analytics/rows";
import { blankToNull } from "../blank-to-null";

export const LogRowSchema = z.object({
  timestamp: z.string(),
  integration_id: z.string(),
  method: z.string(),
  path: z.string(),
  status: Amount,
  duration_ms: Amount,
  key_id: z.string(),
  request_id: z.string(),
  code: z.string(),
  calls: Amount.optional(),
});
export type LogRow = z.infer<typeof LogRowSchema>;

export type LogEntry = {
  at: number;
  integrationId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  keyId: string | null;
  requestId: string | null;
  /** Gateway error code when the gateway answered itself. */
  code: string | null;
  /** Calls this row stands for: Analytics Engine samples adaptively and can keep one row for several calls (docs/streaming.md). */
  calls: number;
};

/** One row of the request log as the API returns it. */
export function toLogEntry(row: LogRow): LogEntry {
  return {
    at: parseTime(row.timestamp),
    integrationId: row.integration_id,
    method: row.method,
    path: row.path || "/",
    status: Number(row.status),
    durationMs: Math.round(Number(row.duration_ms)),
    keyId: blankToNull(row.key_id),
    requestId: blankToNull(row.request_id),
    code: blankToNull(row.code),
    calls: Math.max(1, Math.round(Number(row.calls)) || 1),
  };
}
