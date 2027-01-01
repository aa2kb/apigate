import type { OpenAPIHono } from "@hono/zod-openapi";

import { clerkWebhook } from "../handlers/clerk-webhook";
import * as me from "../handlers/me";
import * as profile from "../handlers/profile";
import * as system from "../handlers/system";
import * as systemRoutes from "../routes";
import type { AppEnv } from "../types";
import * as accountRoutes from "./account";

/** Registers the account routes in request matching order. */
export function mountAccountRoutes(app: OpenAPIHono<AppEnv>): void {
  app.openapi(systemRoutes.health, system.health);
  // Register documentation separately. Only the signature verifier may parse this body.
  app.openAPIRegistry.registerPath(systemRoutes.clerkWebhookDoc);
  app.post("/api/webhooks/clerk", clerkWebhook);
  app.openapi(accountRoutes.getMe, me.getMe);
  app.openapi(accountRoutes.onboarding, me.onboarding);
  app.openapi(accountRoutes.listMyInvitations, me.listMyInvitations);
  app.openapi(accountRoutes.acceptInvitation, me.acceptInvitation);
  app.openapi(accountRoutes.declineInvitation, me.declineInvitation);
  app.openapi(accountRoutes.uploadAvatar, profile.uploadAvatar);
  app.openapi(accountRoutes.deleteAvatar, profile.deleteAvatar);
  app.openAPIRegistry.registerPath(accountRoutes.avatarDoc);
  app.get("/api/avatars/:userId/:file", profile.getAvatar);
  app.openapi(accountRoutes.listApiTokens, me.listApiTokens);
  app.openapi(accountRoutes.createApiToken, me.createApiToken);
  app.openapi(accountRoutes.deleteApiToken, me.deleteApiToken);
}
