import type { Connection } from "../../../db/schema";
import { parseStoredTransform } from "../../lib/transform";
import type { Transform } from "../../lib/transform";
import { hostRouterUrl, routerUrl } from "../../lib/urls";
import { isStaticProvider } from "../../providers/static";
import { allowedHostOf } from "../connections/allowed-host";
import type { RouteMethod } from "./endpoint-settings";
import { endpointStatus } from "./endpoint-status";
import type { EndpointStatus } from "./endpoint-status";
import type { IntegrationRecord } from "./integration-record";
import { toRouteMethod } from "./to-route-method";

/** Public shape of an endpoint (never includes secrets or tokens). */
export type IntegrationDto = {
  id: string;
  teamId: string;
  name: string;
  status: EndpointStatus;
  /** "none" = a public upstream (callers still need a gateway key); otherwise the kind of the connection that signs requests to the origin. */
  authentication: "none" | "oauth" | "api_key" | "bearer" | "basic";
  upstreamUrl: string | null;
  connectionId: string | null;
  connection: {
    id: string;
    name: string;
    provider: string;
    status: Connection["status"];
    allowedHost: string | null;
  } | null;
  routeMethod: RouteMethod;
  routePath: string | null;
  timeoutSeconds: number;
  rateLimitPerMinute: number;
  allowedOrigins: string[];
  logRequests: boolean;
  transform: Transform;
  routerUrl: string;
  /** Gateway URL of the route on the team's domain; null without a route path. */
  routeUrl: string | null;
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number | null;
};

/** Where callers reach an endpoint: the origin of its gateway, or the legacy public URL for a detached record. */
type EndpointAddress = { publicUrl: string; gatewayOrigin?: string };

function authenticationOf({
  integration,
  connection,
}: IntegrationRecord): IntegrationDto["authentication"] {
  if (!integration.connectionId) return "none";
  return connection && isStaticProvider(connection.provider) ? connection.provider : "oauth";
}

function describeConnection(connection: Connection): IntegrationDto["connection"] {
  return {
    id: connection.id,
    name: connection.name,
    provider: connection.provider,
    status: connection.status,
    allowedHost: allowedHostOf(connection.providerConfig),
  };
}

function gatewayUrls(
  { integration }: IntegrationRecord,
  { gatewayOrigin, publicUrl }: EndpointAddress,
): Pick<IntegrationDto, "routerUrl" | "routeUrl"> {
  if (!gatewayOrigin) {
    return { routerUrl: routerUrl(publicUrl, integration.teamId, integration.id), routeUrl: null };
  }
  return {
    routerUrl: hostRouterUrl(gatewayOrigin, integration.id),
    routeUrl: integration.routePath
      ? `${gatewayOrigin.replace(/\/+$/, "")}${integration.routePath}`
      : null,
  };
}

/** What the API shows of an endpoint. */
export function toIntegrationDto(
  record: IntegrationRecord,
  address: EndpointAddress,
): IntegrationDto {
  const { integration, connection } = record;
  return {
    id: integration.id,
    teamId: integration.teamId,
    name: integration.name,
    status: endpointStatus(integration, connection),
    authentication: authenticationOf(record),
    upstreamUrl: integration.upstreamUrl,
    connectionId: integration.connectionId,
    connection: connection ? describeConnection(connection) : null,
    routeMethod: toRouteMethod(integration.routeMethod),
    routePath: integration.routePath,
    timeoutSeconds: integration.timeoutSeconds,
    rateLimitPerMinute: integration.rateLimitPerMinute,
    allowedOrigins: integration.allowedOrigins,
    logRequests: integration.logRequests,
    transform: parseStoredTransform(JSON.stringify(integration.transform)),
    ...gatewayUrls(record, address),
    createdAt: integration.createdAt,
    updatedAt: integration.updatedAt,
    lastUsedAt: integration.lastUsedAt,
  };
}
