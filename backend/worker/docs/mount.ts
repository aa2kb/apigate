import type { OpenAPIHono } from "@hono/zod-openapi";
import type { MiddlewareHandler } from "hono";

import { isAppHost } from "../gateway/is-app-host";
import { hostOf } from "../lib/host-of";
import { publicOrigin } from "../lib/public-origin";
import { appOrigin } from "../lib/urls";
import type { AppEnv } from "../types";
import { llmsTxt } from "./llms";
import { openApiDocument } from "./openapi";
import { API_REFERENCE_PATH, DOCS_PATH, LEGACY_DOCS_PATH, LLMS_PATH, OPENAPI_PATH } from "./paths";

const CACHE = { "Cache-Control": "public, max-age=300" };

/**
 * Public docs: the OpenAPI JSON, /llms.txt and the redirects to the docs site. The docs pages themselves
 * (/docs, /docs/api-reference) are static files built from docs/, served by the platform from the apex.
 * Mount after every route is registered.
 */
export function mountDocs(app: OpenAPIHono<AppEnv>): void {
  const doc = (env: AppEnv["Bindings"]) =>
    openApiDocument(app, publicOrigin(env.PUBLIC_URL), appOrigin(env));
  app.get(OPENAPI_PATH, (c) => c.json(doc(c.env), 200, CACHE));
  app.get(LLMS_PATH, (c) =>
    c.text(llmsTxt(doc(c.env), publicOrigin(c.env.PUBLIC_URL), appOrigin(c.env)), 200, CACHE),
  );
  app.get(LEGACY_DOCS_PATH, (c) =>
    c.redirect(`${publicOrigin(c.env.PUBLIC_URL)}${API_REFERENCE_PATH}/`, 301),
  );
  // The docs live on the apex only: the app host sends /docs… there (same path).
  const toApex: MiddlewareHandler<AppEnv> = async (c, next) => {
    const host = hostOf(c.req.url);
    if (
      isAppHost(host, c.env) &&
      host === hostOf(appOrigin(c.env)) &&
      host !== hostOf(c.env.PUBLIC_URL)
    ) {
      const { pathname, search } = new URL(c.req.url);
      return c.redirect(`${publicOrigin(c.env.PUBLIC_URL)}${pathname}${search}`, 301);
    }
    await next();
    return undefined;
  };
  app.get(DOCS_PATH, toApex);
  app.get(`${DOCS_PATH}/*`, toApex);
}
