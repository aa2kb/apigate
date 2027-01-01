import { createRoute, z } from "@hono/zod-openapi";

import * as fields from "../schema-fields";
import * as s from "../schemas";
import * as account from "../schemas-account";
import { access } from "./access";
import { errors, session, unavailable } from "./error-responses";
import { json } from "./json-response";
import { body } from "./request-body";

// ── Me, onboarding, my invitations ───────────────────────────────────────────

export const getMe = createRoute({
  method: "get",
  path: "/api/me",
  tags: ["Me"],
  summary: "Current user, their teams and pending invitations",
  ...access("user"),
  responses: { 200: json(s.MeSchema, "Me"), ...errors(...session) },
});

export const onboarding = createRoute({
  method: "post",
  path: "/api/onboarding",
  tags: ["Me"],
  summary:
    'First-login step: returns pending invitations, or creates the personal team "First Last" when there are none',
  ...access("user"),
  responses: {
    200: json(s.OnboardingSchema, "Teams and invitations"),
    ...errors(401, 403),
    503: unavailable,
  },
});

export const listMyInvitations = createRoute({
  method: "get",
  path: "/api/invitations",
  tags: ["Me"],
  summary: "Pending invitations for my email",
  ...access("user"),
  responses: { 200: json(z.array(s.InvitationSchema), "Invitations"), ...errors(...session) },
});

export const acceptInvitation = createRoute({
  method: "post",
  path: "/api/invitations/{invitationId}/accept",
  tags: ["Me"],
  summary: "Join the team",
  ...access("user"),
  request: { params: fields.InvitationParams },
  responses: { 200: json(s.TeamSchema, "Joined team"), ...errors(...session, 404, 409) },
});

export const declineInvitation = createRoute({
  method: "post",
  path: "/api/invitations/{invitationId}/decline",
  tags: ["Me"],
  summary: "Decline an invitation",
  ...access("user"),
  request: { params: fields.InvitationParams },
  responses: { 200: json(s.Ok, "Declined"), ...errors(...session, 404, 409) },
});

export const uploadAvatar = createRoute({
  method: "put",
  path: "/api/me/avatar",
  tags: ["Me"],
  summary: "Upload my profile photo (WebP, PNG or JPEG, up to 512 KB); replaces the old one",
  ...access("user"),
  request: {
    body: {
      content: { "image/webp": { schema: z.string().openapi({ format: "binary" }) } },
      required: true,
    },
  },
  responses: {
    200: json(s.AvatarSchema, "Photo URL, also saved as my imageUrl"),
    ...errors(...session, 400),
  },
});

export const deleteAvatar = createRoute({
  method: "delete",
  path: "/api/me/avatar",
  tags: ["Me"],
  summary: "Remove my profile photo",
  ...access("user"),
  responses: { 200: json(s.Ok, "Removed"), ...errors(...session) },
});

/** Documentation only: served by a raw handler (image bytes). */
export const avatarDoc = createRoute({
  method: "get",
  path: "/api/avatars/{userId}/{file}",
  tags: ["Me"],
  summary: "A profile photo (public, cached for a year)",
  request: { params: z.object({ userId: z.string(), file: z.string() }) },
  responses: { 200: { description: "The image" }, ...errors(404) },
});

export const listApiTokens = createRoute({
  method: "get",
  path: "/api/me/tokens",
  tags: ["Me"],
  summary: "My API tokens (prefix, expiry, last used)",
  ...access("user"),
  responses: { 200: json(z.array(account.ApiTokenSchema), "Tokens"), ...errors(...session) },
});

export const createApiToken = createRoute({
  method: "post",
  path: "/api/me/tokens",
  tags: ["Me"],
  summary: "Create an API token that acts as me; the secret is returned once",
  ...access("user"),
  request: body(account.CreateApiTokenBody),
  responses: { 201: json(account.CreatedApiTokenSchema, "Created"), ...errors(400, ...session) },
});

export const deleteApiToken = createRoute({
  method: "delete",
  path: "/api/me/tokens/{tokenId}",
  tags: ["Me"],
  summary: "Revoke one of my API tokens",
  ...access("user"),
  request: { params: fields.TokenParams },
  responses: { 200: json(s.Ok, "Revoked"), ...errors(...session, 404) },
});
