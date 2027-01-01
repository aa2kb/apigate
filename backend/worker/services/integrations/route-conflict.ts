import { conflict } from "../../lib/errors";

/**
 * Explains a route that is already taken; any other error stays as it is.
 * Postgres checks route conflicts on both assignment and endpoint edits (migration 0001).
 */
export function routeConflict(error: unknown): unknown {
  const reason = error instanceof Error ? (error.cause ?? error) : error;
  return /Gateway route conflict|duplicate key/i.test(String(reason))
    ? conflict("This method and gateway path are already in use.")
    : error;
}
