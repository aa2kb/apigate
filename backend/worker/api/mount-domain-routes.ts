import type { OpenAPIHono } from "@hono/zod-openapi";

import * as domains from "../handlers/domains";
import type { AppEnv } from "../types";
import * as domainsRoutes from "./domains";

/** Registers the domain routes in request matching order. */
export function mountDomainRoutes(app: OpenAPIHono<AppEnv>): void {
  app.openapi(domainsRoutes.listDomains, domains.listDomains);
  app.openapi(domainsRoutes.domainAddress, domains.domainAddress);
  app.openapi(domainsRoutes.customDomains, domains.customDomains);
  app.openapi(domainsRoutes.checkSlug, domains.checkSlug);
  app.openapi(domainsRoutes.changeSlug, domains.changeSlug);
  app.openapi(domainsRoutes.addDomain, domains.addDomain);
  app.openapi(domainsRoutes.checkDomain, domains.checkDomain);
  app.openapi(domainsRoutes.setPrimaryDomain, domains.setPrimaryDomain);
  app.openapi(domainsRoutes.clearPrimaryDomain, domains.clearPrimaryDomain);
  app.openapi(domainsRoutes.removeDomain, domains.removeDomain);
}
