import type { Target } from "../directory/snapshot";
import type { Bindings } from "../types";
import type { Refusal } from "./refusal";
import { tokenStub } from "./token-stub";

/** Takes one of the endpoint's requests for this minute. Null when there is no limit, or some are left. */
export async function checkRateLimit(
  env: Bindings,
  { id, rateLimitPerMinute }: Target,
): Promise<Refusal | null> {
  if (rateLimitPerMinute <= 0) return null;
  const slot = await tokenStub(env, `rl:${id}`).takeRateSlot(rateLimitPerMinute);
  if (slot.allowed) return null;
  return {
    status: 429,
    code: "rate_limited",
    message: `This endpoint is limited to ${rateLimitPerMinute} requests per minute`,
    headers: { "retry-after": String(slot.retryAfterSeconds) },
  };
}
