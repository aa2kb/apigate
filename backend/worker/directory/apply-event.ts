import { createDb } from "../../db/client";
import { gatewayReceipts } from "../../db/schema";
import type { Bindings } from "../types";
import type { GatewayEvent } from "./activity";
import { openEvent } from "./open-event";
import { recordIdentity } from "./record-identity";
import { recordLastUse } from "./record-last-use";

/** Writes one queued gateway event to the database, once, however often the queue delivers it. */
export async function applyEvent(env: Bindings, event: GatewayEvent): Promise<void> {
  const activity = await openEvent(env, event);
  // The unique receipt serializes duplicate deliveries. A rollback also releases the receipt.
  await createDb(env).transaction(async (tx) => {
    const claimed = await tx
      .insert(gatewayReceipts)
      .values({ id: event.id, received: Date.now() })
      .onConflictDoNothing()
      .returning();
    if (claimed.length === 0) return;
    await recordLastUse(tx, activity);
    await recordIdentity(tx, event.id, activity);
  });
}
