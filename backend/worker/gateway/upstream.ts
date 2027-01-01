import type { OAuthProvider, ProviderContext } from "../providers/types";

/** The message of the error for an upstream that took too long. */
export const UPSTREAM_TIMEOUT = "The upstream didn't answer in time";

export type UpstreamCall = {
  /** The full URL to send to (joinUrl of the endpoint's upstream URL and the caller's path). */
  url: string;
  method: string;
  headers: Headers;
  body: ArrayBuffer | ReadableStream | null;
  /** Signs the request with a connection's token; left out for a public upstream. */
  auth?: { provider: OAuthProvider; ctx: ProviderContext; accessToken: string };
  /** Longest wait for the upstream's response headers; the body can stream for longer. */
  timeoutMs?: number;
  fetcher?: typeof fetch;
};

type Deadline = { signal: AbortSignal | null; stop: () => void };

/** Aborts after the given time. Without a time there is no limit. */
function startDeadline(timeoutMs = 0): Deadline {
  const controller = timeoutMs === 0 ? null : new AbortController();
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  return { signal: controller?.signal ?? null, stop: () => clearTimeout(timer) };
}

/** Sends one request to the upstream, signed with the connection's credentials when there is one. */
export async function callUpstream(call: UpstreamCall): Promise<Response> {
  const { url, method, body, auth, timeoutMs, fetcher = fetch } = call;
  const headers = new Headers(call.headers);
  auth?.provider.signRequest(auth.ctx, headers, auth.accessToken);
  const { signal, stop } = startDeadline(timeoutMs);
  try {
    return await fetcher(url, { method, headers, body, redirect: "manual", signal });
  } catch (error) {
    if (signal?.aborted) throw new Error(UPSTREAM_TIMEOUT, { cause: error });
    throw error;
  } finally {
    stop();
  }
}

export { forwardableRequestHeaders } from "./forwardable-request-headers";
export { passableResponseHeaders } from "./passable-response-headers";
