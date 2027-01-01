import type { Db } from "../../db/client";
import type { Team } from "../../db/schema";
import type { Bindings } from "../types";
import type { AnalyticsRange } from "./analytics-sql";
import { flowsSql } from "./analytics-sql/flows-sql";
import { queryRows } from "./analytics/query-rows";
import { listGatewayKeys } from "./gateway-keys";
import { listIntegrations } from "./integrations";
import { FlowRowSchema } from "./network-map/sum-flows";
import { toNetworkMap } from "./network-map/to-network-map";
import type { NetworkMap } from "./network-map/to-network-map";
import { primaryHost } from "./team-gateway";

/** Callers, gateway and endpoints of a team with the traffic between them. */
export async function getNetworkMap(
  { db, env }: { db: Db; env: Bindings },
  team: Pick<Team, "id" | "slug">,
  range: AnalyticsRange,
): Promise<NetworkMap> {
  const [result, keys, integrations, host] = await Promise.all([
    queryRows(env, flowsSql({ teamId: team.id }, range), { row: FlowRowSchema }),
    listGatewayKeys(db, team.id),
    listIntegrations(db, team.id),
    primaryHost(db, env, team),
  ]);
  return toNetworkMap(range, result, { keys, integrations, host });
}
