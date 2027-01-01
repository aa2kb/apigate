import type { Context, TypedResponse } from "hono";

import { apiError } from "./lib/errors";
import type { ApiError } from "./lib/errors";
import type { AppEnv } from "./types";

/** The answer to a call that would write while writes are paused. */
export function writePaused(c: Context<AppEnv>): Response & TypedResponse<ApiError, 503, "json"> {
  c.header("Retry-After", "60");
  c.header("Cache-Control", "no-store");
  return c.json(apiError("read_only", "Writes are temporarily paused. Please retry."), 503);
}
