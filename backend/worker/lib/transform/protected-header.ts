import type { Direction } from "./model";

const PROTECTED_BOTH: ReadonlySet<string> = new Set([
  "authorization",
  "proxy-authorization",
  "x-gateway-key",
  "x-gateway-request-id",
  "host",
  "connection",
  "keep-alive",
  "content-length",
  "content-encoding",
  "transfer-encoding",
  "te",
  "trailer",
  "upgrade",
  "cookie",
  "set-cookie",
  "forwarded",
  "x-real-ip",
  "true-client-ip",
  "cdn-loop",
]);

/** Gateway, authentication and transport headers that generic rules may not touch (case-insensitive). */
export function isProtectedHeader(
  name: string,
  direction: Direction,
  extra: readonly string[] = [],
): boolean {
  const header = name.toLowerCase();
  if (
    PROTECTED_BOTH.has(header) ||
    header.startsWith("cf-") ||
    header.startsWith("proxy-") ||
    header.startsWith("x-forwarded-")
  ) {
    return true;
  }
  if (direction === "response" && header.startsWith("access-control-")) return true;
  return extra.some((entry) => entry.toLowerCase() === header);
}
