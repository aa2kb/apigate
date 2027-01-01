import { eventFor } from "../directory/event-for";
import type { ObservedRequest, Usage } from "../gateway/gateway-call";
import { logFailure } from "../log-failure";
import { collectIdentity } from "../services/identity/collect-identity";
import type { Bindings } from "../types";
import { writeLog } from "../write-log";

type Collected = Awaited<ReturnType<typeof collectIdentity>>;

async function identityOf(
  env: Bindings,
  usage: Usage,
  { req, body, endpoint }: ObservedRequest,
): Promise<Collected | undefined> {
  const { target, identity } = endpoint;
  if (!target.logRequests || !identity) return undefined;
  return collectIdentity({ env, identity }, usage, { request: req, buffer: body }).catch(
    logFailure({ operation: "proxy.identity", fallback: undefined, traceId: usage.requestId }),
  );
}

/** Puts one answered call on the queue, sealed. The Backend Worker writes it to the database. */
export async function queueUsage(
  env: Bindings,
  usage: Usage,
  observed: ObservedRequest,
): Promise<void> {
  const { requestId, path: _path, ...event } = usage;
  const queue = env.GATEWAY_EVENTS;
  if (!queue) throw new Error("Missing gateway bindings");
  const identity = await identityOf(env, usage, observed);
  const message = await eventFor(env, requestId, { ...event, identity });
  // One more try. When that fails too, the caller logs the lost usage event.
  await queue.send(message).catch(async (error: unknown) => {
    writeLog({ level: "warn", operation: "proxy.usage.retry", error, traceId: requestId });
    return queue.send(message);
  });
}
