import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connections } from "../../../db/schema";
import type { Connection } from "../../../db/schema";
import { badRequest } from "../../lib/errors";
import { allowedHostOf } from "../connections/allowed-host";
import { hostOfUrl } from "../connections/host-of-url";

/** The connection an endpoint of this team wants to use for a destination. */
type WantedConnection = { teamId: string; connectionId: string; upstreamUrl: string };

/** The connection must be this team's, and allowed for the destination: same host. */
export async function findAllowedConnection(
  db: Db,
  { teamId, connectionId, upstreamUrl }: WantedConnection,
): Promise<Connection> {
  const [connection] = await db
    .select()
    .from(connections)
    .where(and(eq(connections.id, connectionId), eq(connections.teamId, teamId)));
  if (!connection) throw badRequest("That connection isn't in this team.");
  const allowed = allowedHostOf(connection.providerConfig);
  if (!allowed || allowed !== hostOfUrl(upstreamUrl)) {
    throw badRequest(
      "Choose a destination on this connection's allowed host, or select a different connection.",
    );
  }
  return connection;
}
