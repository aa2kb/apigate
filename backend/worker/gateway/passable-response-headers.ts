/** Response headers never passed back to the caller. */
const DROP_RESPONSE: ReadonlySet<string> = new Set([
  "set-cookie",
  "connection",
  "keep-alive",
  "transfer-encoding",
]);

/** The origin's headers without cookies and transport ones. */
export function passableResponseHeaders(source: Headers): Headers {
  const headers = new Headers();
  for (const [name, value] of source) {
    if (!DROP_RESPONSE.has(name.toLowerCase())) headers.append(name, value);
  }
  return headers;
}
