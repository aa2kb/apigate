import type { Endpoint } from "../directory/snapshot";
import { apiError } from "../lib/errors";
import { now } from "../lib/time";
import { logFailure } from "../log-failure";
import { checkRateLimit } from "./check-rate-limit";
import type { GatewayCall, Outcome } from "./gateway-call";
import { identifyCaller } from "./identify-caller";
import { prepareCredential } from "./prepare-credential";
import type { Refusal, Step } from "./refusal";
import { resolveDestination } from "./resolve-destination";
import { resolveUpstreamUrl } from "./resolve-upstream-url";
import { rewriteRequest } from "./rewrite-request";
import { sendUpstream } from "./send-upstream";
import { transformResponse } from "./transform-response";

type Caller = { keyId: string; endpoint: Endpoint };
type Answered = { res: Response; original: ArrayBuffer | null };

/** Checks, signs and sends the call, then applies the endpoint's response rules. */
async function callOrigin(
  { c, path, requestId }: GatewayCall,
  { keyId, endpoint }: Caller,
): Promise<Step<Answered>> {
  const { target, access } = endpoint;
  const { method, raw } = c.req;
  const destination = resolveDestination(endpoint, { method, path });
  if (!destination.ok) return destination;
  const limited = await checkRateLimit(c.env, target);
  if (limited) return { ok: false, refusal: limited };
  const { upstreamUrl, signer } = destination.value;
  const url = resolveUpstreamUrl(upstreamUrl, path, new URL(c.req.url).search);
  if (!url.ok) return url;
  const credential = await prepareCredential(c.env, signer, { keyId, access });
  if (!credential.ok) return credential;
  const request = await rewriteRequest(raw, target.transform.request, requestId);
  const sent = await sendUpstream(
    c.env,
    { ...request, url: url.value, method, timeoutSeconds: target.timeoutSeconds },
    { credential: credential.value, keyId },
  );
  if (!sent.ok) return sent;
  const res = await transformResponse(sent.value, method, {
    rules: target.transform.response,
    ctx: { requestId, now: () => new Date() },
  });
  return { ok: true, value: { res, original: request.original } };
}

/** Records the use of the key, endpoint and connection. A failure never touches the answer. */
async function recordUsage(
  call: GatewayCall,
  { keyId, endpoint }: Caller,
  { res, original }: Answered,
): Promise<void> {
  const { c, source, teamId, gatewayId, integrationId, path, requestId, started } = call;
  const usage = {
    teamId,
    endpointId: integrationId,
    gatewayId,
    keyId,
    connectionId: endpoint.connection?.id ?? null,
    at: started,
    ms: now() - started,
    path,
    status: res.status,
    requestId,
  };
  await source
    .record(usage, { req: c.req.raw, body: original, endpoint })
    .catch(logFailure({ operation: "gateway.usage", fallback: undefined, traceId: requestId }));
}

/** Passes a call on to the endpoint's upstream, or answers it with the reason it cannot. */
export async function forwardCall(call: GatewayCall): Promise<Outcome> {
  const { c } = call;
  const respond = ({ status, code, message, headers }: Refusal): Response =>
    c.json(apiError(code, message), status, headers);
  const caller = await identifyCaller(call);
  if (!caller.ok) {
    const { keyId, refusal } = caller;
    return { res: respond(refusal), keyId, code: refusal.code, endpoint: null };
  }
  const { keyId, endpoint } = caller;
  const answer = await callOrigin(call, caller);
  if (!answer.ok) {
    const { refusal } = answer;
    return { res: respond(refusal), keyId, code: refusal.code, endpoint: endpoint.target };
  }
  c.executionCtx.waitUntil(recordUsage(call, caller, answer.value));
  return { res: answer.value.res, keyId, code: null, endpoint: endpoint.target };
}
