import type { OpenAPIHono } from "@hono/zod-openapi";

import * as analytics from "../handlers/analytics";
import * as discovery from "../handlers/discovery";
import * as groups from "../handlers/groups";
import * as identity from "../handlers/identity";
import type { AppEnv } from "../types";
import * as analyticsRoutes from "./analytics";
import * as discoveryRoutes from "./discovery";
import * as groupsRoutes from "./groups";
import * as identityRoutes from "./identity";

/** Registers the analytics routes in request matching order. */
export function mountAnalyticsRoutes(app: OpenAPIHono<AppEnv>): void {
  app.openapi(analyticsRoutes.teamAnalytics, analytics.teamAnalytics);
  app.openapi(analyticsRoutes.networkMap, analytics.networkMap);
  app.openapi(analyticsRoutes.listApis, analytics.listApis);
  app.openapi(identityRoutes.usersList, identity.usersList);
  app.openapi(identityRoutes.usersGet, identity.usersGet);
  app.openapi(identityRoutes.usersDelete, identity.usersDelete);
  app.openapi(identityRoutes.usersRetention, identity.usersRetention);
  app.openapi(identityRoutes.identityGet, identity.identityGet);
  app.openapi(identityRoutes.identitySet, identity.identitySet);
  app.openapi(identityRoutes.identityPreview, identity.identityPreview);
  app.openapi(discoveryRoutes.listDiscovery, discovery.listDiscovery);
  app.openapi(discoveryRoutes.discoverySettings, discovery.discoverySettings);
  app.openapi(discoveryRoutes.discoveryGroups, discovery.discoveryGroups);
  app.openapi(discoveryRoutes.setDiscovery, discovery.setDiscovery);
  app.openapi(discoveryRoutes.createFamily, discovery.createFamily);
  app.openapi(discoveryRoutes.assignApis, discovery.assignApis);
  app.openapi(groupsRoutes.listGroups, groups.listGroups);
  app.openapi(groupsRoutes.createGroup, groups.createGroup);
  app.openapi(groupsRoutes.deleteGroup, groups.deleteGroup);
  app.openapi(groupsRoutes.previewGroup, groups.previewGroup);
  app.openapi(groupsRoutes.suggestGroup, groups.suggestGroup);
  app.openapi(analyticsRoutes.listLogs, analytics.listLogs);
}
