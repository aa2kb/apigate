import type { OpenAPIHono } from "@hono/zod-openapi";

import { handleCallback } from "../gateway/callback";
import { handleRouter } from "../gateway/router";
import * as systemRoutes from "../routes";
import type { AppEnv } from "../types";

/** Registers the proxy routes in request matching order. */
export function mountProxyRoutes(app: OpenAPIHono<AppEnv>): void {
  // Gateway endpoints (documented in routes.ts; raw handlers because they redirect / proxy).
  app.openAPIRegistry.registerPath(systemRoutes.oauthCallback);
  app.openAPIRegistry.registerPath(systemRoutes.routerDoc);
  app.all("/:integrationId/api/router", handleRouter); // team domain / custom domain (team from the host)
  app.all("/:integrationId/api/router/*", handleRouter);
  app.get("/:teamId/:connectionId/api/callback", handleCallback);
  app.all("/:teamId/:integrationId/api/router", handleRouter);
  app.all("/:teamId/:integrationId/api/router/*", handleRouter);
}
