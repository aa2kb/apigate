import { OpenAPIHono } from "@hono/zod-openapi";

import { ReadOnlyViolation } from "../db/read";
import { mountAccountRoutes } from "./api/mount-account-routes";
import { mountAnalyticsRoutes } from "./api/mount-analytics-routes";
import { mountDomainRoutes } from "./api/mount-domain-routes";
import { mountGatewayRoutes } from "./api/mount-gateway-routes";
import { mountIntegrationRoutes } from "./api/mount-integration-routes";
import { mountProxyRoutes } from "./api/mount-proxy-routes";
import { mountTeamRoutes } from "./api/mount-team-routes";
import { publishChanges } from "./directory/publish-changes";
import { mountDocs } from "./docs/mount";
import { guardWrites } from "./guard-writes";
import { apiError } from "./lib/errors";
import { HttpError } from "./lib/http-error";
import { withDb } from "./middleware/db";
import { teamHost } from "./middleware/team-host";
import type { AppEnv } from "./types";
import { writeLog } from "./write-log";
import { writePaused } from "./write-paused";

/** Header on the bridge's "not mine" 404: Void serves the request instead (middleware/01.existing-app.ts). */
export const FALLTHROUGH_HEADER = "x-apigate-fallthrough";

/**
 * The whole Worker HTTP app: /api/* plus the per-integration gateway endpoints.
 * `bridge`: inside Void, paths this app doesn't own (SPA pages) answer 404 with FALLTHROUGH_HEADER instead of
 * serving the SPA from ASSETS, so Void's own asset and page handling takes over.
 */
export function createApp(options: { bridge?: boolean } = {}): OpenAPIHono<AppEnv> {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (result.success) return;
      const [issue] = result.error.issues;
      const path = issue?.path.join(".") ?? "";
      return c.json(
        apiError(
          "invalid_request",
          `${path === "" ? "request" : path}: ${issue?.message ?? "Invalid"}`,
        ),
        400,
      );
    },
  });

  app.use("*", guardWrites);
  app.use("*", withDb());
  app.use("*", publishChanges);
  // Team domains and custom domains only reach the router (docs/team-domains.md).
  app.use("*", teamHost());

  mountAccountRoutes(app);
  mountTeamRoutes(app);
  mountIntegrationRoutes(app);
  mountGatewayRoutes(app);
  mountAnalyticsRoutes(app);
  mountDomainRoutes(app);
  mountProxyRoutes(app);

  // Public docs: /docs (Scalar, self-hosted), /api/openapi.json, /llms.txt (docs/api-docs.md).
  mountDocs(app);

  // The Worker runs first for every path but /assets/* (wrangler.jsonc): app pages fall through to the SPA.
  app.notFound(async (c) => {
    if (c.req.path.startsWith("/api/")) {
      return c.json(apiError("not_found", "Route not found"), 404);
    }
    if (options.bridge) return c.body(null, 404, { [FALLTHROUGH_HEADER]: "1" });
    return c.env.ASSETS
      ? c.env.ASSETS.fetch(c.req.raw)
      : c.json(apiError("not_found", "Route not found"), 404);
  });
  app.onError((err, c) => {
    if (err instanceof ReadOnlyViolation || err.cause instanceof ReadOnlyViolation) {
      return writePaused(c);
    }
    if (err instanceof HttpError) return c.json(apiError(err.code, err.message), err.status);
    // Query errors can include bound parameters and encrypted fields.
    writeLog({ level: "error", operation: "request.failed", error: err });
    return c.json(apiError("internal", "Something went wrong"), 500);
  });
  return app;
}

export type App = ReturnType<typeof createApp>;
