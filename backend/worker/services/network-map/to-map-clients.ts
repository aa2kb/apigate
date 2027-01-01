import type { GatewayKey } from "../../../db/schema";
import { sumFlows } from "./sum-flows";
import type { FlowRow, Traffic } from "./sum-flows";

/** A caller: a gateway key, or `id: null` for calls without a valid key (refused). */
export type MapClient = Traffic & { id: string | null; name: string; lastUsedAt: number | null };

const MAX_CLIENTS = 6;

/** The busiest callers, at most 6, with one more for calls without a valid key when there are any. */
export function toMapClients(
  rows: FlowRow[],
  keys: Pick<GatewayKey, "id" | "name" | "lastUsedAt" | "revokedAt">[],
): MapClient[] {
  const clients: MapClient[] = keys
    .filter((key) => key.revokedAt === null)
    .map(({ id, name, lastUsedAt }) => ({
      id,
      name,
      lastUsedAt,
      ...sumFlows(rows.filter((row) => row.key_id === id)),
    }));
  const anonymous = sumFlows(rows.filter((row) => !row.key_id));
  if (anonymous.requests > 0) {
    clients.push({ id: null, name: "No valid key", lastUsedAt: null, ...anonymous });
  }
  return clients
    .toSorted(
      (one, other) =>
        other.requests - one.requests || (other.lastUsedAt ?? 0) - (one.lastUsedAt ?? 0),
    )
    .slice(0, MAX_CLIENTS);
}
