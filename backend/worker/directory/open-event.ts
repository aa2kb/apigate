import { z } from "zod";

import { getCipher } from "../lib/cipher";
import type { Bindings } from "../types";
import { ACTIVITY_PURPOSE, activitySchema } from "./activity";
import type { GatewayEvent } from "./activity";

const MAX_SEALED_LENGTH = 32_000;
const DAY_MS = 86_400_000;
const MAX_AGE_DAYS = 30;
const MAX_CLOCK_SKEW_MS = 60_000;

// The event comes from the queue, so its shape is checked before anything is decrypted.
const eventSchema = z.object({
  kind: z.literal("activity"),
  id: z.string().regex(/^[a-z0-9]{12}$/),
  data: z.string().max(MAX_SEALED_LENGTH),
});

/** An activity that was checked after it came back from the queue. */
export type OpenedActivity = z.infer<typeof activitySchema>;

/** Decrypts a queued event and checks that it belongs to its ID and has a believable time. */
export async function openEvent(env: Bindings, event: GatewayEvent): Promise<OpenedActivity> {
  const received = eventSchema.safeParse(event);
  if (!received.success) throw new Error("Unexpected event");
  const cipher = await getCipher(env);
  const sealed: unknown = JSON.parse(await cipher.decrypt(received.data.data));
  const parts: readonly unknown[] = Array.isArray(sealed) ? sealed : [];
  const [purpose, id, input] = parts;
  if (purpose !== ACTIVITY_PURPOSE || id !== received.data.id) {
    throw new Error("Mismatched gateway event");
  }
  const activity = activitySchema.parse(input);
  const { at } = activity;
  if (at < Date.now() - MAX_AGE_DAYS * DAY_MS || at > Date.now() + MAX_CLOCK_SKEW_MS) {
    throw new Error("Invalid event time");
  }
  return activity;
}
