import { directoryKey, directoryName } from "../directory/snapshot";
import type { Snapshot } from "../directory/snapshot";
import { unpackSnapshot } from "../directory/unpack-snapshot";
import { tokenStub } from "../gateway/token-stub";
import { isId } from "../lib/is-id";
import type { Bindings } from "../types";

const KV_CACHE_SECONDS = 30;

/** The published settings of the gateway at an address, or null when there is none. */
export async function readSnapshot(env: Bindings, address: string): Promise<Snapshot | null> {
  if (!env.GATEWAY_KV || !env.GATEWAY_EVENTS) throw new Error("Missing gateway bindings");
  const key = await directoryKey(address);
  const raw = await env.GATEWAY_KV.get(key, { cacheTtl: KV_CACHE_SECONDS });
  // Only an absent record gets one internal lookup. A decoding error is
  // never treated as a cache miss. Both sources must authenticate the host.
  const sealed = raw ?? (await tokenStub(env, directoryName).resolveGateway(key));
  if (sealed === null) return null;
  const snapshot = await unpackSnapshot(env, key, sealed);
  if (!isId("tm", snapshot.teamId) || !isId("gw", snapshot.gatewayId)) {
    throw new Error("Invalid address");
  }
  return snapshot;
}
