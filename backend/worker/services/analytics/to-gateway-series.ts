import type { Period } from "./fill-buckets";
import { groupBy } from "./group-by";
import type { MetricRow } from "./rows";
import { toRequestSeries } from "./to-request-series";
import type { RequestSeries } from "./to-request-series";

export type GatewaySeries = RequestSeries & { gatewayId: string };

/** A request series per gateway. Calls saved without a gateway belong to the default one. */
export function toGatewaySeries(
  period: Period,
  rows: (MetricRow & { gateway_id?: string | undefined })[],
  defaultId: string,
): GatewaySeries[] {
  const groups = groupBy(rows, ({ gateway_id: id }) =>
    id === undefined || id === "" ? defaultId : id,
  );
  return [...groups].map(([gatewayId, list]) => ({ gatewayId, ...toRequestSeries(period, list) }));
}
