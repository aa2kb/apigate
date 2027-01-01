import { applyBodyRules } from "../lib/transform/apply-body-rules";
import { isJsonContentType } from "../lib/transform/is-json-content-type";
import { JSON_BODY_LIMIT } from "../lib/transform/model";
import type { BodyRule, RuleContext } from "../lib/transform/model";
import { readBounded } from "../lib/transform/read-bounded";

type Body = ArrayBuffer | ReadableStream | null;

const toBuffer = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;

/**
 * Applies an endpoint's JSON rules to the request body on its way to the origin.
 * Bodies that are not JSON (by content type), not valid JSON or bigger than 1 MiB pass through untouched.
 */
export async function transformRequestBody(
  headers: Headers,
  body: Body,
  { rules, ctx }: { rules: readonly BodyRule[]; ctx: RuleContext },
): Promise<{ body: Body; retryable: boolean | null }> {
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
