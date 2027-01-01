import { applyBodyRules } from "../lib/transform/apply-body-rules";
import { applyHeaderRules } from "../lib/transform/apply-header-rules";
import { isJsonContentType } from "../lib/transform/is-json-content-type";
import { JSON_BODY_LIMIT } from "../lib/transform/model";
import type { DirectionRules, RuleContext } from "../lib/transform/model";
import { readBounded } from "../lib/transform/read-bounded";
import { passableResponseHeaders } from "./passable-response-headers";

const BODILESS_STATUSES: ReadonlySet<number> = new Set([204, 304]);

/**
 * Applies an endpoint's header and JSON rules to the origin's response before it goes to the caller.
 * A body is only read when JSON rules exist and the response is JSON; everything else streams through as before.
 */
export async function transformResponse(
  res: Response,
  method: string,
  { rules, ctx }: { rules: DirectionRules; ctx: RuleContext },
): Promise<Response> {
  const headers = passableResponseHeaders(res.headers);
  applyHeaderRules(headers, rules.headers, ctx);
  const init = { status: res.status, statusText: res.statusText };
  const hasBody = res.body && method !== "HEAD" && !BODILESS_STATUSES.has(res.status);
  if (!hasBody || rules.body.length === 0 || !isJsonContentType(res.headers.get("content-type"))) {
    return new Response(res.body, { ...init, headers });
  }
  const read = await readBounded(res.body, JSON_BODY_LIMIT);
  if (!read.complete) return new Response(read.stream, { ...init, headers });
  const outcome = applyBodyRules(new TextDecoder().decode(read.bytes), rules.body, ctx);
  if (outcome.text === null) return new Response(read.bytes, { ...init, headers });
  // The body is rewritten as plain text: the old length and encoding no longer describe it.
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(outcome.text, { ...init, headers });
}
