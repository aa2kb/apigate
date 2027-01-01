import type { GatewayKey } from "../../../db/schema";
import type { AnalyticsRange } from "../analytics-sql";
import type { QueryResult } from "../analytics/query-rows";
import { successRate } from "../analytics/success-rate";
import type { AnalyticsTotals } from "../analytics/to-analytics";
import { blankToNull } from "../blank-to-null";
import { endpointStatus } from "../integrations/endpoint-status";
import type { EndpointStatus } from "../integrations/endpoint-status";
import { sumFlows } from "./sum-flows";
import type { FlowRow, Traffic } from "./sum-flows";
import { toMapClients } from "./to-map-clients";
import type { MapClient } from "./to-map-clients";

type Endpoint = Parameters<typeof endpointStatus>[0] & { id: string; name: string };
type EndpointConnection = Parameters<typeof endpointStatus>[1];
export type MapEndpoint = Traffic & { id: string; name: string; status: EndpointStatus };
export type MapFlow = {
  keyId: string | null;
  integrationId: string;
  requests: number;
  errors: number;
};
export type NetworkMap = {
  range: AnalyticsRange;
  available: boolean;
  /** Host the gateway answers on, e.g. k3j9x2ab.apigate.dev. */
  host: string;
  totals: AnalyticsTotals;
  clients: MapClient[];
  endpoints: MapEndpoint[];
  flows: MapFlow[];
};
type MapParts = {
  keys: Pick<GatewayKey, "id" | "name" | "lastUsedAt" | "revokedAt">[];
  integrations: { integration: Endpoint; connection: EndpointConnection }[];
  host: string;
};

function toMapEndpoints(rows: FlowRow[], integrations: MapParts["integrations"]): MapEndpoint[] {
  return integrations
    .map(({ integration, connection }) => ({
      id: integration.id,
      name: integration.name,
      status: endpointStatus(integration, connection),
      ...sumFlows(rows.filter((row) => row.integration_id === integration.id)),
    }))
    .toSorted((one, other) => other.requests - one.requests);
}

/** Clients → gateway → endpoints with traffic per node and per edge (busiest first; at most 6 clients, every endpoint). */
export function toNetworkMap(
  range: AnalyticsRange,
  { available, rows }: QueryResult<FlowRow>,
  { keys, integrations, host }: MapParts,
): NetworkMap {
  const total = sumFlows(rows);
  return {
    range,
    available,
    host,
    totals: {
      ...total,
      successRate: successRate(total),
    },
    clients: toMapClients(rows, keys),
    endpoints: toMapEndpoints(rows, integrations),
    flows: rows.map((row) => ({
      keyId: blankToNull(row.key_id),
      integrationId: row.integration_id,
      requests: Number(row.requests),
      errors: Number(row.errors),
    })),
  };
}
