import type { Connection, Integration } from "../../../db/schema";

/** Whether an endpoint can take calls. */
export type EndpointStatus = "draft" | "ready" | "connected" | "needs_reconnect";

/** The state of an endpoint follows its connection; a public upstream is always usable, no URL means a draft. */
export function endpointStatus(
  endpoint: Pick<Integration, "upstreamUrl" | "connectionId">,
  connection: Pick<Connection, "status"> | null | undefined,
): EndpointStatus {
  if (!endpoint.upstreamUrl) return "draft";
  if (!endpoint.connectionId) return "connected";
  if (!connection) return "draft";
  return connection.status;
}
