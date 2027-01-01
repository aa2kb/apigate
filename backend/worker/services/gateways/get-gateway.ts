import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { gateways } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import { defaultGatewayId } from "../../lib/ids";

/** Find a gateway only if the team owns it. */
export async function getGateway(
  db: Db,
  teamId: string,
  id = defaultGatewayId(teamId),
): Promise<typeof gateways.$inferSelect> {
  const row = await db.query.gateways.findFirst({
    where: and(eq(gateways.id, id), eq(gateways.teamId, teamId)),
  });
  if (!row) throw notFound("Gateway");
  return row;
}
