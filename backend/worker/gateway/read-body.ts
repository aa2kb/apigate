/** Bodies up to this size are buffered so a request can be retried after a token refresh. */
export const RETRY_BODY_LIMIT = 1024 * 1024;

/** A request body: a buffer can be sent a second time, a stream only once. */
export type RequestBody = { body: ArrayBuffer | ReadableStream | null; retryable: boolean };

/** Reads the request body: buffered when small enough to retry, otherwise streamed. */
export async function readBody(req: Request): Promise<RequestBody> {
  if (req.method === "GET" || req.method === "HEAD" || !req.body) {
    return { body: null, retryable: true };
  }
  const length = Number(req.headers.get("content-length") ?? Number.NaN);
  if (Number.isFinite(length) && length <= RETRY_BODY_LIMIT) {
    return { body: await req.arrayBuffer(), retryable: true };
  }
  return { body: req.body, retryable: false };
}
