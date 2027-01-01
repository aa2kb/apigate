import { ROUTE_METHODS } from "./endpoint-settings";
import type { RouteMethod } from "./endpoint-settings";

/** The saved route method of an endpoint. The API only ever saves a known one. */
export function toRouteMethod(saved: string): RouteMethod {
  return ROUTE_METHODS.find((method) => method === saved) ?? "ANY";
}
