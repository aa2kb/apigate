import { OpenAPIHono } from "@hono/zod-openapi";
import { timing } from "hono/timing";

import { ReadOnlyViolation } from "../db/read";
import { publishChanges } from "./directory/publisher";
import { mountDocs } from "./docs/mount";
import { handleCallback } from "./gateway/callback";
import { handleRouter } from "./gateway/router";
import * as activity from "./handlers/activity";
import * as analytics from "./handlers/analytics";
import { clerkWebhook } from "./handlers/clerk-webhook";
import * as connections from "./handlers/connections";
import * as discovery from "./handlers/discovery";
import * as domains from "./handlers/domains";
import * as gateways from "./handlers/gateways";
import * as groups from "./handlers/groups";
import * as identity from "./handlers/identity";
import * as integrations from "./handlers/integrations";
import * as keys from "./handlers/keys";
import * as me from "./handlers/me";
import * as members from "./handlers/members";
import * as profile from "./handlers/profile";
import * as system from "./handlers/system";
import * as teams from "./handlers/teams";
import * as workspace from "./handlers/workspace";
import { apiError, HttpError } from "./lib/errors";
import { withDb } from "./middleware/db";
import { teamHost } from "./middleware/team-host";
import { guardWrites, writePaused } from "./read-only";
import * as routes from "./routes";
import type { AppEnv } from "./types";

/** Header on the bridge's "not mine" 404: Void serves the request instead (middleware/01.existing-app.ts). */
export const FALLTHROUGH_HEADER = "x-apigate-fallthrough";

/**
 * The whole Worker HTTP app: /api/* plus the per-integration gateway endpoints.
 * `bridge`: inside Void, paths this app doesn't own (SPA pages) answer 404 with FALLTHROUGH_HEADER instead of
 * serving the SPA from ASSETS, so Void's own asset and page handling takes over.
 */
export function createApp(options: { bridge?: boolean } = {}) {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const [issue] = result.error.issues;
        return c.json(
          apiError(
            "invalid_request",
            `${issue?.path.join(".") || "request"}: ${issue?.message ?? "Invalid"}`,
          ),
          400,
        );
      }
      return undefined;
    },
  });

  app.use("*", guardWrites);
  app.use("*", withDb());
  app.use("*", publishChanges);
  // Team domains and custom domains only reach the router (docs/team-domains.md).
  app.use("*", teamHost());

  // Routes (definitions in worker/routes.ts).
  app.openapi(routes.health, system.health);
  // Register documentation separately. Only the signature verifier may parse this body.
  app.openAPIRegistry.registerPath(routes.clerkWebhookDoc);
  app.post("/api/webhooks/clerk", clerkWebhook);
  app.openapi(routes.getMe, me.getMe);
  app.openapi(routes.onboarding, me.onboarding);
  app.openapi(routes.listMyInvitations, me.listMyInvitations);
  app.openapi(routes.acceptInvitation, me.acceptInvitation);
  app.openapi(routes.declineInvitation, me.declineInvitation);
  app.openapi(routes.uploadAvatar, profile.uploadAvatar);
  app.openapi(routes.deleteAvatar, profile.deleteAvatar);
  app.openAPIRegistry.registerPath(routes.avatarDoc);
  app.get("/api/avatars/:userId/:file", profile.getAvatar);
  app.openapi(routes.listApiTokens, me.listApiTokens);
  app.openapi(routes.createApiToken, me.createApiToken);
  app.openapi(routes.deleteApiToken, me.deleteApiToken);
  app.openapi(routes.listTeams, teams.listTeams);
  app.openapi(routes.createTeam, teams.createTeam);
  app.openapi(routes.getTeam, teams.getTeam);
  app.openapi(routes.renameTeam, teams.renameTeam);
  app.openapi(routes.deleteTeam, teams.deleteTeam);
  app.openapi(routes.listActivity, activity.listActivity);
  app.openapi(routes.getBranding, workspace.getBranding);
  app.openapi(routes.setBranding, workspace.setBranding);
  app.openapi(routes.resetBranding, workspace.resetBranding);
  app.openapi(routes.uploadLogo, workspace.uploadLogo);
  app.openapi(routes.deleteLogo, workspace.deleteLogo);
  app.openapi(routes.publicBranding, workspace.publicBranding);
  app.openapi(routes.resourceSharing, workspace.resourceSharing);
  app.openAPIRegistry.registerPath(routes.logoDoc);
  app.get("/api/logos/:file", timing(), workspace.logo);
  app.openapi(routes.listMembers, members.listMembers);
  app.openapi(routes.changeMemberRole, members.changeMemberRole);
  app.openapi(routes.removeMember, members.removeMember);
  app.openapi(routes.listTeamInvitations, members.listTeamInvitations);
  app.openapi(routes.inviteMember, members.inviteMember);
  app.openapi(routes.revokeInvitation, members.revokeInvitation);
  app.openapi(routes.listProviders, integrations.listProviders);
  app.openapi(routes.listIntegrations, integrations.listIntegrations);
  app.openapi(routes.createIntegration, integrations.createIntegration);
  app.openapi(routes.getIntegration, integrations.getIntegration);
  app.openapi(routes.integrationAnalytics, integrations.integrationAnalytics);
  app.openapi(routes.updateIntegration, integrations.updateIntegration);
  app.openapi(routes.previewTransform, integrations.previewTransform);
  app.openapi(routes.deleteIntegration, integrations.deleteIntegration);
  app.openapi(routes.listConnections, connections.listConnections);
  app.openapi(routes.createConnection, connections.createConnection);
  app.openapi(routes.getConnectionRecord, connections.getConnectionRecord);
  app.openapi(routes.updateConnection, connections.updateConnection);
  app.openapi(routes.deleteConnection, connections.deleteConnection);
  app.openapi(routes.authorizeConnection, connections.authorizeConnection);
  app.openapi(routes.getSignInStatus, connections.getSignInStatus);
  app.openapi(routes.testConnection, connections.testConnection);
  app.openapi(routes.refreshConnection, connections.refreshConnection);
  app.openapi(routes.disconnectConnection, connections.disconnectConnection);
  app.openapi(routes.listGateways, gateways.listGateways);
  app.openapi(routes.gatewayNetwork, gateways.gatewayNetwork);
  app.openapi(routes.createGateway, gateways.createGateway);
  app.openapi(routes.updateGateway, gateways.updateGateway);
  app.openapi(routes.assignEndpoint, gateways.assignEndpoint);
  app.openapi(routes.assignKey, gateways.assignKey);
  app.openapi(routes.listKeys, keys.listKeys);
  app.openapi(routes.createKey, keys.createKey);
  app.openapi(routes.revealKey, keys.revealKey);
  app.openapi(routes.deleteKey, keys.deleteKey);
  app.openapi(routes.teamAnalytics, analytics.teamAnalytics);
  app.openapi(routes.networkMap, analytics.networkMap);
  app.openapi(routes.listApis, analytics.listApis);
  app.openapi(routes.usersList, identity.usersList);
  app.openapi(routes.usersGet, identity.usersGet);
  app.openapi(routes.usersDelete, identity.usersDelete);
  app.openapi(routes.usersRetention, identity.usersRetention);
  app.openapi(routes.identityGet, identity.identityGet);
  app.openapi(routes.identitySet, identity.identitySet);
  app.openapi(routes.identityPreview, identity.identityPreview);
  app.openapi(routes.listDiscovery, discovery.listDiscovery);
  app.openapi(routes.discoverySettings, discovery.discoverySettings);
  app.openapi(routes.discoveryGroups, discovery.discoveryGroups);
  app.openapi(routes.setDiscovery, discovery.setDiscovery);
  app.openapi(routes.createFamily, discovery.createFamily);
  app.openapi(routes.assignApis, discovery.assignApis);
  app.openapi(routes.listGroups, groups.listGroups);
  app.openapi(routes.createGroup, groups.createGroup);
  app.openapi(routes.deleteGroup, groups.deleteGroup);
  app.openapi(routes.previewGroup, groups.previewGroup);
  app.openapi(routes.suggestGroup, groups.suggestGroup);
  app.openapi(routes.listLogs, analytics.listLogs);
  app.openapi(routes.listDomains, domains.listDomains);
  app.openapi(routes.domainAddress, domains.domainAddress);
  app.openapi(routes.customDomains, domains.customDomains);
  app.openapi(routes.checkSlug, domains.checkSlug);
  app.openapi(routes.changeSlug, domains.changeSlug);
  app.openapi(routes.addDomain, domains.addDomain);
  app.openapi(routes.checkDomain, domains.checkDomain);
  app.openapi(routes.setPrimaryDomain, domains.setPrimaryDomain);
  app.openapi(routes.clearPrimaryDomain, domains.clearPrimaryDomain);
  app.openapi(routes.removeDomain, domains.removeDomain);

  // Gateway endpoints (documented in routes.ts; raw handlers because they redirect / proxy).
  app.openAPIRegistry.registerPath(routes.oauthCallback);
  app.openAPIRegistry.registerPath(routes.routerDoc);
  app.all("/:integrationId/api/router", handleRouter); // team domain / custom domain (team from the host)
  app.all("/:integrationId/api/router/*", handleRouter);
  app.get("/:teamId/:connectionId/api/callback", handleCallback);
  app.all("/:teamId/:integrationId/api/router", handleRouter);
  app.all("/:teamId/:integrationId/api/router/*", handleRouter);

  // Public docs: /docs (Scalar, self-hosted), /api/openapi.json, /llms.txt (docs/api-docs.md).
  mountDocs(app);

  // The Worker runs first for every path but /assets/* (wrangler.jsonc): app pages fall through to the SPA.
  app.notFound((c) => {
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
    console.error("Request failed", err.name);
    return c.json(apiError("internal", "Something went wrong"), 500);
  });
  return app;
}

export type App = ReturnType<typeof createApp>;
