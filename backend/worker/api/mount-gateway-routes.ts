import type { OpenAPIHono } from "@hono/zod-openapi";

import * as gateways from "../handlers/gateways";
import * as keys from "../handlers/keys";
import type { AppEnv } from "../types";
import * as gatewaysRoutes from "./gateways";

/** Registers the gateway routes in request matching order. */
export function mountGatewayRoutes(app: OpenAPIHono<AppEnv>): void {
  app.openapi(gatewaysRoutes.listGateways, gateways.listGateways);
  app.openapi(gatewaysRoutes.gatewayNetwork, gateways.gatewayNetwork);
  app.openapi(gatewaysRoutes.createGateway, gateways.createGateway);
  app.openapi(gatewaysRoutes.updateGateway, gateways.updateGateway);
  app.openapi(gatewaysRoutes.assignEndpoint, gateways.assignEndpoint);
  app.openapi(gatewaysRoutes.assignKey, gateways.assignKey);
  app.openapi(gatewaysRoutes.listKeys, keys.listKeys);
  app.openapi(gatewaysRoutes.createKey, keys.createKey);
  app.openapi(gatewaysRoutes.revealKey, keys.revealKey);
  app.openapi(gatewaysRoutes.deleteKey, keys.deleteKey);
}
