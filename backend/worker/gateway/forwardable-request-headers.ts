/** Request headers never forwarded to the provider. */
const DROP_REQUEST: ReadonlySet<string> = new Set([
  "authorization",
  "cookie",
  "host",
  "x-gateway-key",
  "content-length",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "te",
  "trailer",
  "forwarded",
  "x-real-ip",
  "true-client-ip",
  "cdn-loop",
  "origin",
  "referer",
]);

/** The caller's headers without gateway, browser and transport ones. */
export function forwardableRequestHeaders(source: Headers): Headers {
  const headers = new Headers();
  for (const [name, value] of source) {
    const lower = name.toLowerCase();
    const dropped =
      DROP_REQUEST.has(lower) ||
      lower.startsWith("cf-") ||
      lower.startsWith("x-forwarded-") ||
      lower.startsWith("proxy-");
    if (!dropped) headers.set(name, value);
  }
  return headers;
}
