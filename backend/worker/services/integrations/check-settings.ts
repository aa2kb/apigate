import { badRequest } from "../../lib/errors";
import { ROUTE_METHODS } from "./endpoint-settings";
import type { EndpointSettings } from "./endpoint-settings";

const TIMEOUT_MAX_SECONDS = 120;
const RATE_LIMIT_MAX = 100_000;

function isWholeNumber(value: number, { from, to }: { from: number; to: number }): boolean {
  return Number.isInteger(value) && value >= from && value <= to;
}

/** Refuses an unknown method and numbers outside their limits. Settings that are left out are fine. */
export function checkSettings({
  routeMethod = "ANY",
  timeoutSeconds = 1,
  rateLimitPerMinute = 0,
}: EndpointSettings): void {
  if (!ROUTE_METHODS.includes(routeMethod)) {
    throw badRequest("Method must be ANY, GET, POST, PUT, PATCH or DELETE.");
  }
  if (!isWholeNumber(timeoutSeconds, { from: 1, to: TIMEOUT_MAX_SECONDS })) {
    throw badRequest(`Timeout must be a whole number of seconds from 1 to ${TIMEOUT_MAX_SECONDS}.`);
  }
  if (!isWholeNumber(rateLimitPerMinute, { from: 0, to: RATE_LIMIT_MAX })) {
    throw badRequest(
      `Requests per minute must be a whole number from 0 (no limit) to ${RATE_LIMIT_MAX}.`,
    );
  }
}
