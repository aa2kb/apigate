import { applyHeaderRules } from "../lib/transform/apply-header-rules";
import type { DirectionRules } from "../lib/transform/model";
import { forwardableRequestHeaders } from "./forwardable-request-headers";
import { readBody } from "./read-body";
import type { RequestBody } from "./read-body";
import { transformRequestBody } from "./transform-request-body";

/** A caller's request as it goes to the origin, still without the credential. */
export type RewrittenRequest = RequestBody & {
  headers: Headers;
  /** The body the caller sent, when it was read whole. */
  original: ArrayBuffer | null;
};

/**
 * Applies the endpoint's request rules. They run before the credential is added, so rules can never
 * replace or reveal it.
 */
export async function rewriteRequest(
  req: Request,
  rules: DirectionRules,
  requestId: string,
): Promise<RewrittenRequest> {
  const read = await readBody(req);
  const headers = forwardableRequestHeaders(req.headers);
  // One instant per direction, so a header and a body rule using the current time agree.
  const requestAt = new Date();
  const ruleContext = { requestId, now: () => requestAt };
  applyHeaderRules(headers, rules.headers, ruleContext);
  const { body, retryable } = await transformRequestBody(headers, read.body, {
    rules: rules.body,
    ctx: ruleContext,
  });
  return {
    headers,
    body,
    retryable: retryable ?? read.retryable,
    original: read.body instanceof ArrayBuffer ? read.body : null,
  };
}
