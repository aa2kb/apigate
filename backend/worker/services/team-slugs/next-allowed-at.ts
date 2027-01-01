import { now, DAY } from "../../lib/time";

/** Return the end of the cooldown when another change must wait. */
export function nextAllowedAt(changedAt: number | null, time = now()): number | null {
  return changedAt !== null && changedAt + DAY > time ? changedAt + DAY : null;
}
