import { Hono } from "hono";
import { handleRouter } from "../gateway/router";
import { apiError, HttpError } from "../lib/errors";
import { withDb } from "../middleware/db";
import { teamHost } from "../middleware/team-host";
import type { AppEnv } from "../types";

/**
 * The proxy Worker's HTTP app (docs/proxy-worker.md): the same host check and the same gateway handler as the main
 * app (worker/app.ts), nothing else. It answers team domains and custom domains; the old path form on the app hosts
 * (/{teamId}/{integrationId}/api/router) is served too, so a route can point either Worker at the same traffic.
 * Any other path is a JSON 404.
 */
export function createProxyApp() {
  const app = new Hono<AppEnv>();

  app.use("*", withDb());
  // Team domains and custom domains only reach the router; unknown hosts get a JSON 404 (docs/team-domains.md).
  app.use("*", teamHost());

  app.all("/:integrationId/api/router", handleRouter); // team domain / custom domain (team from the host)
  app.all("/:integrationId/api/router/*", handleRouter);
  app.all("/:teamId/:integrationId/api/router", handleRouter); // app host, old path form
  app.all("/:teamId/:integrationId/api/router/*", handleRouter);

  app.notFound((c) => c.json(apiError("not_found", "Route not found"), 404));
  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json(apiError(err.code, err.message), err.status);
    console.error(err);
    return c.json(apiError("internal", "Something went wrong"), 500);
  });
  return app;
}
