import { Hono } from "hono";

import { apiError } from "../lib/errors";
import { HttpError } from "../lib/http-error";
import type { AppEnv } from "../types";
import { handleCall } from "./handle-call";

/** Resolve one coherent snapshot per gateway call, including route aliases. */
export function createProxyApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.all("/:integrationId/api/router", handleCall);
  app.all("/:integrationId/api/router/*", handleCall);
  app.all("/:teamId/:integrationId/api/router", handleCall);
  app.all("/:teamId/:integrationId/api/router/*", handleCall);
  app.all("*", handleCall);
  app.onError((error, c) =>
    error instanceof HttpError
      ? c.json(apiError(error.code, error.message), error.status)
      : c.json(apiError("unavailable", "Gateway settings unavailable"), 503),
  );
  return app;
}
