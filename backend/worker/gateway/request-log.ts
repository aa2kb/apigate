/** One router call, as written to Workers Analytics Engine and read back by worker/services/analytics. */
export type RequestLog = {
  teamId: string;
  gatewayId?: string;
  integrationId: string;
  method: string;
  /** Path after /api/router, without the query string. */
  path: string;
  status: number;
  keyId: string | null;
  requestId: string;
  /** Gateway error code when the gateway answered itself (e.g. "unauthorized"); null for provider responses. */
  code: string | null;
  /** Milliseconds until the response headers were ready to send (the provider's time to first byte plus the gateway's own work). */
  durationMs: number;
  /** How the response body ended: sent whole, the provider's stream failed, or the caller went away first. */
  outcome: ResponseOutcome;
  /** Body bytes sent to the caller. */
  bytes: number;
  /** Milliseconds until the body ended (equals durationMs when there was no body). */
  totalMs: number;
};

export type ResponseOutcome = "completed" | "failed" | "aborted";

/** Longest path we keep; blobs share a 16 KB budget per data point. */
export const MAX_PATH = 512;

/**
 * Column layout (keep in sync with worker/services/analytics-sql.ts):
 * index1 integrationId · blob1 teamId · blob2 integrationId · blob3 method · blob4 status · blob5 keyId
 * blob6 path · blob7 requestId · blob8 code · blob9 outcome · blob10 gatewayId · double1 durationMs · double2 status · double3 bytes · double4 totalMs
 * The data point is written when the response body has ended (or the caller went away), not when the headers go out,
 * so it is off the response path: nothing waits for it. Columns 1-8 and doubles 1-2 are the original layout.
 */
export function requestDataPoint(log: RequestLog): AnalyticsEngineDataPoint {
  return {
    indexes: [log.integrationId],
    blobs: [
      log.teamId,
      log.integrationId,
      log.method.toUpperCase(),
      String(log.status),
      log.keyId ?? "",
      log.path.slice(0, MAX_PATH),
      log.requestId,
      log.code ?? "",
      log.outcome,
      log.gatewayId ?? "",
    ],
    doubles: [log.durationMs, log.status, log.bytes, log.totalMs],
  };
}
