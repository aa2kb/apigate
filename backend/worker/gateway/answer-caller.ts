import { now } from "../lib/time";
import { integrationOrigins } from "./cors";
import type { GatewayCall, Outcome } from "./gateway-call";
import { observeBody } from "./observe-body";
import { requestDataPoint } from "./request-log";
import type { ResponseOutcome } from "./request-log";

function callerHeaders({ c, requestId }: GatewayCall, { res, endpoint }: Outcome): Headers {
  const headers = new Headers(res.headers);
  headers.set("x-gateway-request-id", requestId);
  const origin = c.req.header("origin");
  if (endpoint && origin && integrationOrigins(endpoint).includes(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.append("vary", "Origin");
    headers.set("access-control-expose-headers", "x-gateway-request-id");
  }
  return headers;
}

/**
 * A call without a valid key to an address that is no endpoint of this gateway reached nothing of the
 * team's, such as a scanner or a health check. An endpoint can also turn request logging off.
 */
function isLogged({ source }: GatewayCall, { keyId, endpoint }: Outcome): boolean {
  if (!source.attached && keyId === null) return false;
  return endpoint?.logRequests !== false;
}

/**
 * Sends the answer to the caller. The body goes out as the provider sends it; the data point is
 * written when it has ended (docs/streaming.md).
 */
export function answerCaller(call: GatewayCall, outcome: Outcome): Response {
  const { c, gatewayId, teamId, integrationId, path, requestId, started } = call;
  const { res, keyId, code } = outcome;
  const durationMs = now() - started;
  const writeDataPoint = (ended: ResponseOutcome, bytes: number): void => {
    if (!isLogged(call, outcome)) return;
    c.env.GATEWAY_ANALYTICS?.writeDataPoint(
      requestDataPoint({
        gatewayId,
        teamId,
        integrationId,
        method: c.req.method,
        path,
        status: res.status,
        keyId,
        requestId,
        code,
        durationMs,
        outcome: ended,
        bytes,
        totalMs: now() - started,
      }),
    );
  };
  const init = {
    status: res.status,
    statusText: res.statusText,
    headers: callerHeaders(call, outcome),
  };
  if (res.body) return new Response(observeBody(res.body, writeDataPoint), init);
  writeDataPoint("completed", 0);
  return new Response(null, init);
}
