import { and, eq, sql } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { gatewayKeys, integrations, gatewayAccess, gatewayEndpoints } from "../../../db/schema";
import { notFound } from "../../lib/errors";
import { applyGatewayEdit } from "../apply-gateway-edit";

/** Replace the gateways for a team-owned resource in one transaction. */
export async function assign(
  db: Db,
  teamId: string,
  { type, id, ids }: { type: "key" | "endpoint"; id: string; ids: string[] },
): Promise<void> {
  const resource = type === "key" ? gatewayKeys : integrations;
  const [owned] = await db
    .select({ id: resource.id })
    .from(resource)
    .where(and(eq(resource.id, id), eq(resource.teamId, teamId)));
  if (!owned) throw notFound("Resource");
  const selection = JSON.stringify(ids);
  await applyGatewayEdit(db, (tx) =>
    type === "key"
      ? [
          tx.delete(gatewayAccess).where(eq(gatewayAccess.keyId, id)),
          tx
            .insert(gatewayAccess)
            .select(sql`SELECT value, ${id} FROM jsonb_array_elements_text(${selection}::jsonb)`),
        ]
      : [
          tx.delete(gatewayEndpoints).where(eq(gatewayEndpoints.endpointId, id)),
          tx
            .insert(gatewayEndpoints)
            .select(sql`SELECT value, ${id} FROM jsonb_array_elements_text(${selection}::jsonb)`),
        ],
  );
}
