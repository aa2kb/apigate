import type { Change } from "../../schemas-identity";

const KEPT_CHANGES = 20;

/** Puts the newest change first and keeps the last twenty. */
export function addToHistory(change: Change, history: readonly Change[]): Change[] {
  return [change, ...history].slice(0, KEPT_CHANGES);
}
