import type { Bindings } from "../types";
import type { IntegrationToken } from "./integration-token";

/**
 * Stub of a token object (named by connection id, or `rl:{endpointId}` for a rate limit). Kept apart from the Durable Object class so the proxy Worker, which
 * only calls the object (the class lives in the main Worker, docs/proxy-worker.md), does not bundle it.
 */
export function tokenStub(
  env: Pick<Bindings, "INTEGRATION_TOKEN">,
  name: string,
): DurableObjectStub<IntegrationToken> {
  return env.INTEGRATION_TOKEN.get(env.INTEGRATION_TOKEN.idFromName(name));
}
