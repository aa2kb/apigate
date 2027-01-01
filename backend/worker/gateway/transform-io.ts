import {
  applyBodyRules,
  applyHeaderRules,
  isJsonContentType,
  JSON_BODY_LIMIT,
  readBounded,
} from "../lib/transform";
import type { DirectionRules, RuleContext } from "../lib/transform";

const toBuffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer;

/**
 * Applies an endpoint's JSON rules to the request body on its way to the origin.
 * Bodies that are not JSON (by content type), not valid JSON or bigger than 1 MiB pass through untouched.
 */
export async function transformRequestBody(
  headers: Headers,
  body: ArrayBuffer | ReadableStream | null,
  rules: DirectionRules["body"],
  ctx: RuleContext,
): Promise<{ body: ArrayBuffer | ReadableStream | null; retryable: boolean | null }> {
  if (!body || rules.length === 0 || !isJsonContentType(headers.get("content-type"))) {
    return { body, retryable: null };
  }
  if (body instanceof ArrayBuffer) {
    const outcome = applyBodyRules(new TextDecoder().decode(body), rules, ctx);
    return {
      body: outcome.text === null ? body : toBuffer(new TextEncoder().encode(outcome.text)),
      retryable: null,
    };
  }
  const read = await readBounded(body, JSON_BODY_LIMIT);
  if (!read.complete) return { body: read.stream, retryable: false };
  const buffer = toBuffer(read.bytes);
  const outcome = applyBodyRules(new TextDecoder().decode(read.bytes), rules, ctx);
  return {
    body: outcome.text === null ? buffer : toBuffer(new TextEncoder().encode(outcome.text)),
    retryable: true,
  };
}

/**
 * Applies an endpoint's header and JSON rules to the origin's response before it goes to the caller.
 * A body is only read when JSON rules exist and the response is JSON; everything else streams through as before.
 */
export async function transformResponse(
  res: Response,
  headers: Headers,
  rules: DirectionRules,
  ctx: RuleContext,
  method: string,
): Promise<Response> {
  applyHeaderRules(headers, rules.headers, ctx);
  const init = { status: res.status, statusText: res.statusText };
  const hasBody = res.body && method !== "HEAD" && res.status !== 204 && res.status !== 304;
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
