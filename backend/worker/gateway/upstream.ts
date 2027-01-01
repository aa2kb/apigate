import type { OAuthProvider, ProviderContext } from "../providers/types";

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
/** Response headers never passed back to the caller. */
const DROP_RESPONSE: ReadonlySet<string> = new Set([
  "set-cookie",
  "connection",
  "keep-alive",
  "transfer-encoding",
]);

export function forwardableRequestHeaders(source: Headers): Headers {
  const headers = new Headers();
  source.forEach((value, name) => {
    const n = name.toLowerCase();
    if (
      DROP_REQUEST.has(n) ||
      n.startsWith("cf-") ||
      n.startsWith("x-forwarded-") ||
      n.startsWith("proxy-")
    ) {
      return;
    }
    headers.set(name, value);
  });
  return headers;
}

export function passableResponseHeaders(source: Headers): Headers {
  const headers = new Headers();
  source.forEach((value, name) => {
    if (!DROP_RESPONSE.has(name.toLowerCase())) headers.append(name, value);
  });
  return headers;
}

/**
 * First check on a caller's path: no `..` segment and no scheme, even when the slashes are still encoded and
 * only the provider would decode them. `joinUrl` checks the final URL.
 */
export function isSafePath(path: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch (error) {
    if (error instanceof URIError) return false;
    throw error;
  }
  const segments = decoded.replaceAll(/[\t\r\n]/g, "").split(/[/\\]/);
  return !segments.includes("..") && !/^[a-z]+:/i.test(path.replace(/^\/+/, ""));
}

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

/** Thrown when the upstream sent no response headers within the endpoint's timeout. */
export class UpstreamTimeout extends Error {}

/** Sends one request to the upstream, signed with the connection's credentials when there is one. */
export async function callUpstream(call: UpstreamCall): Promise<Response> {
  const headers = new Headers(call.headers);
  call.auth?.provider.signRequest(call.auth.ctx, headers, call.auth.accessToken);
  const controller = call.timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), call.timeoutMs) : null;
  try {
    return await (call.fetcher ?? fetch)(call.url, {
      method: call.method,
      headers,
      body: call.body,
      redirect: "manual",
      signal: controller?.signal ?? null,
    });
  } catch (error) {
    if (controller?.signal.aborted) throw new UpstreamTimeout("The upstream didn't answer in time");
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
