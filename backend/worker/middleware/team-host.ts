import type { MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";

import { resolveHost } from "../gateway/resolve-host";
import { handleRouter } from "../gateway/router";
import { apiError } from "../lib/errors";
import { hostOf } from "../lib/host-of";
import { findRouteAlias } from "../services/integrations/find-route-alias";
import type { AppEnv } from "../types";

/** The path a team host always serves: /{integrationId}/api/router[/…], plus the route paths endpoints set. */
const TEAM_HOST_PATH = /^\/in_[0-9a-z]{16}\/api\/router(\/.*)?$/;

/**
 * Runs first. App hosts continue as usual. Team domains and custom domains only reach the router
 * (with c.var.hostTeamId set); everything else on them, and unknown hosts, get a JSON 404.
 */
export function teamHost(): MiddlewareHandler<AppEnv> {
  return createMiddleware<AppEnv>(async (c, next) => {
    const match = await resolveHost(c.var.db, c.env, hostOf(c.req.url));
    if (match.kind === "app") return next();
    if (match.kind === "team") c.set("hostGatewayId", match.gatewayId);
    if (match.kind === "team" && TEAM_HOST_PATH.test(c.req.path)) {
      c.set("hostTeamId", match.teamId);
      return next();
    }
    if (match.kind === "team") {
      // An endpoint's own route path (settings: gateway path) serves like its router URL: https://{team host}/invoices/… (docs/endpoints-and-authentication.md).
      const alias = await findRouteAlias(c.var.db, {
        teamId: match.teamId,
        method: c.req.method,
        path: c.req.path,
        gatewayId: match.gatewayId,
      });
      if (alias) {
        c.set("hostTeamId", match.teamId);
        c.set("alias", alias);
        return handleRouter(c);
      }
    }
    return c.json(apiError("not_found", "Not found"), 404);
  });
}
