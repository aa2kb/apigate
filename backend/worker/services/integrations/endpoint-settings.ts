import type { Transform } from "../../lib/transform";

/** The methods a gateway route can accept. */
export const ROUTE_METHODS = ["ANY", "GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type RouteMethod = (typeof ROUTE_METHODS)[number];

export type EndpointSettings = {
  routeMethod?: RouteMethod | undefined;
  /** Path on the team's domain, e.g. "/invoices"; null or "/" = none. */
  routePath?: string | null | undefined;
  timeoutSeconds?: number | undefined;
  rateLimitPerMinute?: number | undefined;
  allowedOrigins?: string[] | undefined;
  logRequests?: boolean | undefined;
  /** Header and JSON rules for both directions; replaces all rules when given. */
  transform?: Transform | undefined;
};

export type EndpointInput = EndpointSettings & {
  name?: string | undefined;
  upstreamUrl: string;
  connectionId?: string | null | undefined;
};
export type EndpointPatch = EndpointSettings & {
  name?: string | undefined;
  upstreamUrl?: string | undefined;
  connectionId?: string | null | undefined;
};
