import { eq, sql, and } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { gatewayEndpoints, gatewayAccess, gateways } from "../../../db/schema";
import { badRequest } from "../../lib/errors";
import { newId } from "../../lib/ids";
import { requirePresent } from "../../lib/require-present";
import { now } from "../../lib/time";
import { applyGatewayEdit } from "../apply-gateway-edit";
import type { Batch } from "../apply-gateway-edit";
import { uniqueRandomSlug } from "../team-slugs";
import { getGateway } from "./get-gateway";

type Change = {
  name?: string | undefined;
  endpointIds?: string[] | undefined;
  keyIds?: string[] | undefined;
};

function replaceLinks(tx: Db, id: string, input: Change): PromiseLike<unknown>[] {
  const changes: PromiseLike<unknown>[] = [];
  if (input.endpointIds) {
    changes.push(
      tx.delete(gatewayEndpoints).where(eq(gatewayEndpoints.gatewayId, id)),
      tx
        .insert(gatewayEndpoints)
        .select(
          sql`SELECT ${id}, value FROM jsonb_array_elements_text(${JSON.stringify(input.endpointIds)}::jsonb)`,
        ),
    );
  }
  if (input.keyIds) {
    changes.push(
      tx.delete(gatewayAccess).where(eq(gatewayAccess.gatewayId, id)),
      tx
        .insert(gatewayAccess)
        .select(
          sql`SELECT ${id}, value FROM jsonb_array_elements_text(${JSON.stringify(input.keyIds)}::jsonb)`,
        ),
    );
  }

  return changes;
}

/** jsonb_array_elements_text binds an entire selection once, including large teams. The database checks
 * both ends of each link and route uniqueness before committing the batch. */
export async function saveGateway(
  db: Db,
  teamId: string,
  { input, actor, existing }: { input: Change; actor: string; existing?: string },
): Promise<string> {
  const id = existing ?? newId("gw");
  if (existing) await getGateway(db, teamId, id);
  if (!existing && !input.name) throw badRequest("Enter a gateway name.");
  const slug = existing ? "" : await uniqueRandomSlug(db);
  await applyGatewayEdit(db, (tx) => {
    const changes: Batch = existing
      ? [
          tx
            .update(gateways)
            .set(input.name ? { name: input.name } : { name: sql`name` })
            .where(and(eq(gateways.teamId, teamId), eq(gateways.id, id))),
        ]
      : [
          tx.insert(gateways).values({
            id,
            teamId,
            createdBy: actor,
            name: requirePresent(input.name, "gateway name"),
            slug,
            createdAt: now(),
          }),
        ];
    changes.push(...replaceLinks(tx, id, input));
    return changes;
  });
  return id;
}
