import { HttpError } from "../lib/http-error";
import { signStatic } from "../providers/sign-static";
import type { Bindings } from "../types";
import type { PreparedCredential } from "./prepare-credential";
import type { Refusal, Step } from "./refusal";
import type { RewrittenRequest } from "./rewrite-request";
import { tokenStub } from "./token-stub";
import { callUpstream, UPSTREAM_TIMEOUT } from "./upstream";

/** A request that is ready to go out, and the endpoint's longest wait for an answer. */
export type UpstreamRequest = RewrittenRequest & {
  url: string;
  method: string;
  timeoutSeconds: number;
};

async function sendSigned(
  request: UpstreamRequest,
  credential: PreparedCredential,
): Promise<Response> {
  const headers = new Headers(request.headers);
  if (credential.kind === "static") signStatic(credential.provider, headers, credential.saved);
  const { url, method, body, timeoutSeconds } = request;
  return callUpstream({
    url,
    method,
    headers,
    body,
    timeoutMs: timeoutSeconds * 1000,
    ...(credential.kind === "oauth" && credential.accessToken && { auth: credential }),
  });
}

/** Sends the call; an OAuth token that the upstream refuses is refreshed once and tried again. */
async function sendWithRetry(
  env: Bindings,
  request: UpstreamRequest,
  { credential, keyId }: { credential: PreparedCredential; keyId: string },
): Promise<Response> {
  const res = await sendSigned(request, credential);
  if (res.status !== 401 || !request.retryable || credential.kind !== "oauth") return res;
  const { connectionId } = credential;
  const token = await tokenStub(env, connectionId).forceRefresh(connectionId, {
    source: "gateway",
    gatewayKeyId: keyId,
    reason: "upstream_401",
  });
  if (!token.ok) return res;
  return sendSigned(request, { ...credential, accessToken: token.accessToken });
}

function refusalFor(error: unknown, timeoutSeconds: number): Refusal {
  if (error instanceof HttpError) {
    return { status: 400, code: "invalid_request", message: error.message };
  }
  if (error instanceof Error && error.message === UPSTREAM_TIMEOUT) {
    return {
      status: 504,
      code: "upstream_timeout",
      message: `The upstream didn't answer within ${timeoutSeconds} seconds`,
    };
  }
  return { status: 502, code: "upstream_unreachable", message: "Couldn't reach the provider" };
}

/** Calls the origin. A failed call comes back as the refusal the caller gets. */
export async function sendUpstream(
  env: Bindings,
  request: UpstreamRequest,
  signing: { credential: PreparedCredential; keyId: string },
): Promise<Step<Response>> {
  try {
    return { ok: true, value: await sendWithRetry(env, request, signing) };
  } catch (error) {
    return { ok: false, refusal: refusalFor(error, request.timeoutSeconds) };
  }
}
