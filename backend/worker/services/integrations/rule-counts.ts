import type { Transform } from "../../lib/transform";

type RuleCounts = {
  requestHeaders: number;
  requestBody: number;
  responseHeaders: number;
  responseBody: number;
};

/** How many rules each list holds, for the activity log (never the values). */
export function ruleCounts(transform: Transform): RuleCounts {
  return {
    requestHeaders: transform.request.headers.length,
    requestBody: transform.request.body.length,
    responseHeaders: transform.response.headers.length,
    responseBody: transform.response.body.length,
  };
}
