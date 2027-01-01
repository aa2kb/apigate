import type { TokenResult } from "../../gateway/token-request";
import { HttpError } from "../../lib/errors";

/** The token of a connection; throws 409/502 when the connection has no usable one. */
export function requireToken(result: TokenResult): Extract<TokenResult, { ok: true }> {
  if (result.ok) return result;
  throw new HttpError(result.code === "refresh_failed" ? 502 : 409, result.code, result.message);
}
