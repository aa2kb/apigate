export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Current time in epoch ms (one place to stub in tests). */
export function now(): number {
  return Date.now();
}
