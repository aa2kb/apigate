import type { Bindings } from "./types";

/** True while writes are paused. A backend setting only; never take it from a request. */
export function readOnly(env: Bindings): boolean {
  return env.APIGATE_READ_ONLY === "true";
}
