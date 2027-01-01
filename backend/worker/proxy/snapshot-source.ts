import type { Snapshot } from "../directory/snapshot";
import type { Source } from "../gateway/gateway-call";
import type { Bindings } from "../types";
import { queueUsage } from "./queue-usage";
import { verifyGrant } from "./verify-grant";

type Address = { teamId: string; gatewayId: string; endpointId: string };

/** Answers every question about a called endpoint from one published snapshot. */
export function snapshotSource(
  env: Bindings,
  snapshot: Snapshot,
  { teamId, gatewayId, endpointId }: Address,
): Source {
  if (snapshot.teamId !== teamId || snapshot.gatewayId !== gatewayId) {
    throw new Error("Invalid gateway");
  }
  const endpoint = snapshot.endpoints.find(
    ({ target }) => target.id === endpointId && target.teamId === teamId,
  );
  return {
    attached: Boolean(endpoint),
    endpoint: () => endpoint,
    verify: async (raw) => verifyGrant(snapshot.grants, endpointId, raw),
    record: async (usage, observed) => queueUsage(env, usage, observed),
  };
}
