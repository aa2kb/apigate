import type { IdPrefix } from "./ids";

/** True for ids this app issued with the given prefix. */
export function isId(prefix: IdPrefix, value: string): boolean {
  return new RegExp(`^${prefix}_[0-9a-z]{16}$`).test(value);
}
