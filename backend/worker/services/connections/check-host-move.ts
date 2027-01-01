import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { integrations } from "../../../db/schema";
import type { Connection } from "../../../db/schema";
import { conflict } from "../../lib/errors";
import { allowedHostOf } from "./allowed-host";
import { hostOfUrl } from "./host-of-url";

/** Refuses to move the allowed host away from endpoints that still use the connection. */
export async function checkHostMove(
  db: Db,
  current: Connection,
  providerConfig: Connection["providerConfig"],
): Promise<void> {
  const newHost = allowedHostOf(providerConfig);
  if (newHost === allowedHostOf(current.providerConfig)) return;
  const users = await db
    .select({ name: integrations.name, upstreamUrl: integrations.upstreamUrl })
    .from(integrations)
    .where(eq(integrations.connectionId, current.id));
  const stranded = users.filter(
    ({ upstreamUrl }) => (upstreamUrl ? hostOfUrl(upstreamUrl) : newHost) !== newHost,
  );
  const [first] = stranded;
  if (!first) return;
  throw conflict(
    `${stranded.length === 1 ? `Endpoint "${first.name}" uses` : `${stranded.length} endpoints use`} this connection on its current host. Move ${stranded.length === 1 ? "it" : "them"} to another connection first.`,
  );
}
