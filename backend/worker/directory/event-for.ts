import { getCipher } from "../lib/cipher";
import type { Bindings } from "../types";
import { ACTIVITY_PURPOSE, activitySchema } from "./activity";
import type { Activity, GatewayEvent } from "./activity";

/**
 * Seals an activity for the queue. A purpose tag inside the authenticated encryption binds the data
 * to the event ID.
 */
export async function eventFor(env: Bindings, id: string, input: Activity): Promise<GatewayEvent> {
  const safe = activitySchema.parse(input);
  const cipher = await getCipher(env);
  const data = await cipher.encrypt(JSON.stringify([ACTIVITY_PURPOSE, id, safe]));
  return { kind: "activity", id, data };
}
