import type { Db } from "../../db/client";
import type { GatewayKey, Integration, Team, Connection } from "../../db/schema";
import type { Bindings } from "../types";
import { runSql } from "./analytics";
import type { AnalyticsTotals, MetricRow } from "./analytics";
import { flowsSql } from "./analytics-sql";
import type { AnalyticsRange } from "./analytics-sql";
import { listGatewayKeys } from "./gateway-keys";
import { endpointStatus, listIntegrations } from "./integrations";
import type { EndpointStatus } from "./integrations";
import { primaryHost } from "./team-gateway";

type FlowRow = MetricRow & { key_id: string; integration_id: string };
type Traffic = { requests: number; errors: number; avgMs: number };

/** A caller: a gateway key, or `id: null` for calls without a valid key (refused). */
export type MapClient = Traffic & { id: string | null; name: string; lastUsedAt: number | null };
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

const MAX_NODES = 6;

function sum(rows: FlowRow[]): Traffic {
  const requests = rows.reduce((n, r) => n + Number(r.requests), 0);
  const errors = rows.reduce((n, r) => n + Number(r.errors), 0);
  const duration = rows.reduce((n, r) => n + Number(r.duration_sum), 0);
  return { requests, errors, avgMs: requests ? Math.round(duration / requests) : 0 };
}

const byTraffic = <T extends { requests: number }>(a: T, b: T) => b.requests - a.requests;

/** Clients → gateway → endpoints with traffic per node and per edge (busiest first; at most 6 clients, every endpoint). */
export function toNetworkMap(
  range: AnalyticsRange,
  rows: FlowRow[],
  keys: GatewayKey[],
  integrations: { integration: Integration; connection: Connection | null }[],
  host: string,
  available = true,
): NetworkMap {
  const total = sum(rows);
  const clients: MapClient[] = keys
    .filter((k) => !k.revokedAt)
    .map((k) => ({
      id: k.id,
      name: k.name,
      lastUsedAt: k.lastUsedAt,
      ...sum(rows.filter((r) => r.key_id === k.id)),
    }));
  const anonymous = sum(rows.filter((r) => !r.key_id));
  if (anonymous.requests > 0) {
    clients.push({ id: null, name: "No valid key", lastUsedAt: null, ...anonymous });
  }
  const endpoints: MapEndpoint[] = integrations.map(({ integration: i, connection }) => ({
    id: i.id,
    name: i.name,
    status: endpointStatus(i, connection),
    ...sum(rows.filter((r) => r.integration_id === i.id)),
  }));
  return {
    range,
    available,
    host,
    totals: {
      ...total,
      successRate: total.requests
        ? Math.round(((total.requests - total.errors) / total.requests) * 1000) / 10
        : 100,
    },
    clients: clients
      .sort((a, b) => byTraffic(a, b) || (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0))
      .slice(0, MAX_NODES),
    endpoints: endpoints.sort(byTraffic),
    flows: rows.map((r) => ({
      keyId: r.key_id || null,
      integrationId: r.integration_id,
      requests: Number(r.requests),
      errors: Number(r.errors),
    })),
  };
}

export async function networkMap(
  env: Bindings,
  db: Db,
  team: Pick<Team, "id" | "slug">,
  range: AnalyticsRange,
  fetcher: typeof fetch = fetch,
): Promise<NetworkMap> {
  const [{ available, rows }, keys, integrations, host] = await Promise.all([
    runSql<FlowRow>(env, flowsSql({ teamId: team.id }, range), fetcher),
    listGatewayKeys(db, team.id),
    listIntegrations(db, team.id),
    primaryHost(db, env, team),
  ]);
  return toNetworkMap(range, rows, keys, integrations, host, available);
}
