/**
 * Every API route of the gateway, in one place: method, path, who may call it, request and response.
 * Handlers live in worker/handlers/*; they are bound in worker/app.ts.
 * Browse it as public docs at /docs (OpenAPI JSON at /api/openapi.json, summary at /llms.txt).
 *
 * Auth:
 *   public      — no auth
 *   signedIn()  — Clerk session token or personal API token apt_… (Authorization: Bearer) + allowed email; loads the users row (docs/auth.md)
 *   teamAccess  — member of {teamId} with at least the given role (member < admin < owner)
 *   gateway key — Authorization: Bearer sgw_… (router only, see worker/gateway/router.ts)
 */
import { createRoute, z } from "@hono/zod-openapi";
import type { RouteConfig } from "@hono/zod-openapi";
import { timing } from "hono/timing";

import { gatewayKeyAuth, sessionAuth } from "./docs/security";
import { signedIn } from "./middleware/signed-in";
import { teamAccess } from "./middleware/team-access";
import * as s from "./schemas";
import * as a from "./schemas-activity";
import * as discovery from "./schemas-discovery";
import * as d from "./schemas-domains";
import * as w from "./schemas-gateways";
import * as g from "./schemas-groups";
import * as identity from "./schemas-identity";
import * as workspace from "./schemas-workspace";

type Responses = RouteConfig["responses"];

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});
const body = <T extends z.ZodType>(schema: T) => ({
  body: { content: { "application/json": { schema } }, required: true },
});
const unavailable = json(
  s.ErrorSchema,
  "Temporarily unavailable. For read_only, retry after the Retry-After interval in seconds.",
);
const errors = (...codes: (400 | 401 | 403 | 404 | 409 | 502 | 503)[]): Responses =>
  Object.fromEntries(
    codes.map((code) => [code, code === 503 ? unavailable : json(s.ErrorSchema, "Error")]),
  );
const session = [401, 403, 503] as const;

/** Route auth: the middleware that enforces it plus the OpenAPI security it shows in the docs. */
const user = () => ({ middleware: [signedIn()], security: sessionAuth });
const member = () => ({ middleware: [signedIn(), teamAccess("member")], security: sessionAuth });
const timedMember = () => ({
  middleware: [timing(), ...member().middleware],
  security: sessionAuth,
});
const admin = () => ({ middleware: [signedIn(), teamAccess("admin")], security: sessionAuth });
const timedAdmin = () => ({ middleware: [timing(), ...admin().middleware], security: sessionAuth });
const owner = () => ({ middleware: [signedIn(), teamAccess("owner")], security: sessionAuth });

// ── Health ───────────────────────────────────────────────────────────────────

export const clerkWebhookDoc = createRoute({
  method: "post",
  path: "/api/webhooks/clerk",
  operationId: "clerkWebhook",
  tags: ["System"],
  summary: "Receive signed Clerk user events on the app host",
  description:
    "Clerk only. Requires svix-id, svix-timestamp and svix-signature over the original JSON body. No CLI command.",
  "x-cli": false,
  request: body(
    z.object({
      type: z.enum(["user.created", "user.updated", "user.deleted"]),
      instance_id: z.string(),
      timestamp: z.number(),
      data: z.object({ id: z.string() }).passthrough(),
    }),
  ),
  responses: {
    200: json(s.Ok, "Acknowledged"),
    400: { description: "Invalid signature or event" },
    404: { description: "Not the HTTPS app host" },
    413: { description: "Body exceeds 256 KiB" },
    503: { description: "Retry delivery" },
  },
});

export const health = createRoute({
  method: "get",
  path: "/api/health",
  tags: ["System"],
  summary: "Worker and database check",
  responses: {
    200: json(s.HealthSchema, "Healthy"),
    503: json(s.HealthSchema, "Database unavailable"),
  },
});

// ── Me, onboarding, my invitations ───────────────────────────────────────────

export const getMe = createRoute({
  method: "get",
  path: "/api/me",
  tags: ["Me"],
  summary: "Current user, their teams and pending invitations",
  ...user(),
  responses: { 200: json(s.MeSchema, "Me"), ...errors(...session) },
});

export const onboarding = createRoute({
  method: "post",
  path: "/api/onboarding",
  tags: ["Me"],
  summary:
    'First-login step: returns pending invitations, or creates the personal team "First Last" when there are none',
  ...user(),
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
  ...user(),
  responses: { 200: json(z.array(s.InvitationSchema), "Invitations"), ...errors(...session) },
});

export const acceptInvitation = createRoute({
  method: "post",
  path: "/api/invitations/{invitationId}/accept",
  tags: ["Me"],
  summary: "Join the team",
  ...user(),
  request: { params: s.InvitationParams },
  responses: { 200: json(s.TeamSchema, "Joined team"), ...errors(...session, 404, 409) },
});

export const declineInvitation = createRoute({
  method: "post",
  path: "/api/invitations/{invitationId}/decline",
  tags: ["Me"],
  summary: "Decline an invitation",
  ...user(),
  request: { params: s.InvitationParams },
  responses: { 200: json(s.Ok, "Declined"), ...errors(...session, 404, 409) },
});

export const uploadAvatar = createRoute({
  method: "put",
  path: "/api/me/avatar",
  tags: ["Me"],
  summary: "Upload my profile photo (WebP, PNG or JPEG, up to 512 KB); replaces the old one",
  ...user(),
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
  ...user(),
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
  ...user(),
  responses: { 200: json(z.array(s.ApiTokenSchema), "Tokens"), ...errors(...session) },
});

export const createApiToken = createRoute({
  method: "post",
  path: "/api/me/tokens",
  tags: ["Me"],
  summary: "Create an API token that acts as me; the secret is returned once",
  ...user(),
  request: body(s.CreateApiTokenBody),
  responses: { 201: json(s.CreatedApiTokenSchema, "Created"), ...errors(400, ...session) },
});

export const deleteApiToken = createRoute({
  method: "delete",
  path: "/api/me/tokens/{tokenId}",
  tags: ["Me"],
  summary: "Revoke one of my API tokens",
  ...user(),
  request: { params: s.TokenParams },
  responses: { 200: json(s.Ok, "Revoked"), ...errors(...session, 404) },
});

// ── Teams ────────────────────────────────────────────────────────────────────

export const listTeams = createRoute({
  method: "get",
  path: "/api/teams",
  tags: ["Teams"],
  summary: "Teams I belong to",
  ...user(),
  responses: { 200: json(z.array(s.TeamSchema), "Teams"), ...errors(...session) },
});

export const createTeam = createRoute({
  method: "post",
  path: "/api/teams",
  tags: ["Teams"],
  summary: "Create a team (I become owner)",
  ...user(),
  request: body(s.TeamNameBody),
  responses: { 201: json(s.TeamSchema, "Created"), ...errors(400, ...session) },
});

export const getTeam = createRoute({
  method: "get",
  path: "/api/teams/{teamId}",
  tags: ["Teams"],
  summary: "Team details",
  ...member(),
  request: { params: s.TeamParams },
  responses: { 200: json(s.TeamSchema, "Team"), ...errors(...session, 404) },
});

export const renameTeam = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}",
  tags: ["Teams"],
  summary: "Rename (admin)",
  ...admin(),
  request: { params: s.TeamParams, ...body(s.TeamNameBody) },
  responses: { 200: json(s.TeamSchema, "Renamed"), ...errors(400, ...session, 404) },
});

export const deleteTeam = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}",
  tags: ["Teams"],
  summary: "Delete the team, its integrations and keys (owner)",
  ...owner(),
  request: { params: s.TeamParams },
  responses: { 200: json(s.Ok, "Deleted"), ...errors(...session, 404) },
});

// ── Members ──────────────────────────────────────────────────────────────────

export const getBranding = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/branding",
  tags: ["Teams"],
  summary: "Read the workspace theme and editing permission",
  ...timedMember(),
  request: { params: s.TeamParams },
  responses: { 200: json(workspace.Branding, "Current theme"), ...errors(400, ...session, 404) },
});
export const setBranding = createRoute({
  method: "put",
  path: "/api/teams/{teamId}/branding",
  tags: ["Teams"],
  summary: "Save header visibility and colours with 4.5:1 header contrast (admin)",
  ...timedAdmin(),
  request: { params: s.TeamParams, ...body(workspace.ThemeInput) },
  responses: { 200: json(workspace.Branding, "Updated theme"), ...errors(400, ...session, 404) },
});
export const resetBranding = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/branding",
  tags: ["Teams"],
  summary: "Restore stock theme and remove the logo (admin)",
  ...timedAdmin(),
  request: { params: s.TeamParams },
  responses: { 200: json(workspace.Branding, "Stock theme"), ...errors(400, ...session, 404) },
});
const binary = { schema: z.string().openapi({ format: "binary" }) };
const images = { "image/png": binary, "image/webp": binary, "image/svg+xml": binary };
export const uploadLogo = createRoute({
  method: "put",
  path: "/api/teams/{teamId}/branding/logo",
  tags: ["Teams"],
  summary:
    "Upload a static SVG or a transparent PNG or WebP (240 × 64 recommended, under 512 KB, admin)",
  ...timedAdmin(),
  request: { params: s.TeamParams, body: { content: images, required: true } },
  responses: {
    200: json(workspace.Branding, "Theme with new logo"),
    ...errors(400, ...session, 404),
  },
});
export const deleteLogo = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/branding/logo",
  tags: ["Teams"],
  summary: "Remove the workspace logo (admin)",
  ...timedAdmin(),
  request: { params: s.TeamParams },
  responses: {
    200: json(workspace.Branding, "Theme without logo"),
    ...errors(400, ...session, 404),
  },
});
export const publicBranding = createRoute({
  method: "get",
  path: "/api/branding/{brandId}",
  tags: ["Teams"],
  summary: "Public colours and optional header for a branded link",
  middleware: [timing()],
  request: { params: workspace.BrandParams },
  responses: { 200: json(workspace.PublicTheme, "Public theme only"), ...errors(400, 404) },
});
export const logoDoc = createRoute({
  method: "get",
  path: "/api/logos/{file}",
  tags: ["Teams"],
  summary: "Read an active workspace logo by its public file name",
  request: { params: workspace.LogoParams },
  responses: { 200: { description: "Logo image", content: images }, ...errors(404) },
});
export const resourceSharing = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/sharing",
  tags: ["Teams"],
  summary: "Creators and current team viewers for up to 100 list entries",
  description:
    "Reports list visibility only. Key secrets and editing still require admin access. A former creator has no avatar.",
  ...timedMember(),
  request: { params: s.TeamParams, query: workspace.SharingQuery },
  responses: {
    200: json(workspace.Sharing, "Owners and up to five viewers with the full count"),
    ...errors(400, ...session, 404),
  },
});

export const listMembers = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/members",
  tags: ["Members"],
  summary: "Members and roles",
  ...member(),
  request: { params: s.TeamParams },
  responses: { 200: json(z.array(s.MemberSchema), "Members"), ...errors(...session, 404) },
});

export const changeMemberRole = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/members/{userId}",
  tags: ["Members"],
  summary: "Change a role (owner); a team keeps at least one owner",
  ...owner(),
  request: { params: s.MemberParams, ...body(s.RoleBody) },
  responses: { 200: json(s.Ok, "Changed"), ...errors(400, ...session, 404, 409) },
});

export const removeMember = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/members/{userId}",
  tags: ["Members"],
  summary:
    "Remove a member (admin; owners only by owners) or leave (yourself); the last owner can't leave",
  ...member(),
  request: { params: s.MemberParams },
  responses: { 200: json(s.Ok, "Removed"), ...errors(...session, 404, 409) },
});

// ── Team invitations ─────────────────────────────────────────────────────────

export const listTeamInvitations = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/invitations",
  tags: ["Members"],
  summary: "Pending invitations (admin)",
  ...admin(),
  request: { params: s.TeamParams },
  responses: { 200: json(z.array(s.InvitationSchema), "Invitations"), ...errors(...session, 404) },
});

export const inviteMember = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/invitations",
  tags: ["Members"],
  summary: "Invite an email (admin); an invitation email is sent.",
  ...admin(),
  request: { params: s.TeamParams, ...body(s.InviteBody) },
  responses: { 201: json(s.InvitationSchema, "Invited"), ...errors(400, ...session, 404, 409) },
});

export const revokeInvitation = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/invitations/{invitationId}",
  tags: ["Members"],
  summary: "Revoke (admin)",
  ...admin(),
  request: { params: s.TeamInvitationParams },
  responses: { 200: json(s.Ok, "Revoked"), ...errors(...session, 404, 409) },
});

// ── Providers ────────────────────────────────────────────────────────────────

export const listProviders = createRoute({
  method: "get",
  path: "/api/providers",
  tags: ["Authentication"],
  summary: "Supported OAuth providers and their form fields",
  ...user(),
  responses: { 200: json(z.array(s.ProviderSchema), "Providers"), ...errors(...session) },
});

// ── Endpoints (the API path is /integrations: an endpoint is an integration in the database and the CLI) ──

export const listIntegrations = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/integrations",
  tags: ["Endpoints"],
  summary: "Endpoints with destination, authentication and settings",
  ...member(),
  request: { params: s.TeamParams },
  responses: { 200: json(z.array(s.IntegrationSchema), "Endpoints"), ...errors(...session, 404) },
});

export const createIntegration = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/integrations",
  tags: ["Endpoints"],
  summary:
    "Create an endpoint from its destination URL (admin). Optionally attach a connected OAuth connection and set the route, timeout, rate limit, browser origins and logging. Returns its router URL.",
  ...admin(),
  request: { params: s.TeamParams, ...body(s.CreateIntegrationBody) },
  responses: { 201: json(s.IntegrationSchema, "Created"), ...errors(400, ...session, 404, 409) },
});

export const getIntegration = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/integrations/{integrationId}",
  tags: ["Endpoints"],
  summary: "Endpoint details",
  ...member(),
  request: { params: s.IntegrationParams },
  responses: { 200: json(s.IntegrationSchema, "Endpoint"), ...errors(...session, 404) },
});

export const integrationAnalytics = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/integrations/{integrationId}/analytics",
  tags: ["Endpoints"],
  summary: "Router traffic per time bucket (Workers Analytics Engine)",
  ...member(),
  request: { params: s.IntegrationParams, query: s.AnalyticsQuery },
  responses: { 200: json(s.IntegrationAnalyticsSchema, "Analytics"), ...errors(...session, 404) },
});

export const updateIntegration = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/integrations/{integrationId}",
  tags: ["Endpoints"],
  summary:
    "Change one endpoint's name, destination, connection or settings (admin). Other endpoints that use the same connection are not affected. A connection must be connected and allowed for the destination (same host) when it is newly attached.",
  ...admin(),
  request: { params: s.IntegrationParams, ...body(s.UpdateIntegrationBody) },
  responses: { 200: json(s.IntegrationSchema, "Updated"), ...errors(400, ...session, 404, 409) },
});

export const previewTransform = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/integrations/{integrationId}/transform-preview",
  tags: ["Endpoints"],
  summary:
    "Preview request or response rules on a sample, without calling the origin. Credentials are masked",
  ...member(),
  request: { params: s.IntegrationParams, ...body(s.TransformPreviewBody) },
  responses: {
    200: json(s.TransformPreviewSchema, "Before and after"),
    ...errors(400, ...session, 404),
  },
});

export const deleteIntegration = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/integrations/{integrationId}",
  tags: ["Endpoints"],
  summary: "Delete the endpoint and its scoped keys (admin). Its connection stays",
  ...admin(),
  request: { params: s.IntegrationParams },
  responses: { 200: json(s.Ok, "Deleted"), ...errors(...session, 404) },
});

// ── Authentication: OAuth connections shared by endpoints ────────────────────

export const listConnections = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/connections",
  tags: ["Authentication"],
  summary: "OAuth connections with status, allowed host, scope and the endpoints that use each",
  ...member(),
  request: { params: s.TeamParams },
  responses: {
    200: json(z.array(s.ConnectionRecordSchema), "Connections"),
    ...errors(...session, 404),
  },
});

export const createConnection = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/connections",
  tags: ["Authentication"],
  summary:
    "Create an OAuth connection (admin): client ID and secret, authorize and token URLs, the allowed upstream URL and scope. Then authorize it. Returns its callback URL (register it at the provider).",
  ...admin(),
  request: { params: s.TeamParams, ...body(s.CreateConnectionBody) },
  responses: {
    201: json(
      s.ConnectionRecordSchema,
      "Created (draft until the credentials are complete, then ready)",
    ),
    ...errors(400, ...session, 404),
  },
});

export const getConnectionRecord = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/connections/{connectionId}",
  tags: ["Authentication"],
  summary: "Connection details with the endpoints that use it",
  ...member(),
  request: { params: s.ConnectionParams },
  responses: { 200: json(s.ConnectionRecordSchema, "Connection"), ...errors(...session, 404) },
});

export const updateConnection = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/connections/{connectionId}",
  tags: ["Authentication"],
  summary:
    "Set name, client ID/secret and API settings (admin). Changing credentials or settings disconnects every endpoint that uses it; changing a URL or client authentication without the client secret removes the saved secret. The allowed host can't change while endpoints use another host.",
  ...admin(),
  request: { params: s.ConnectionParams, ...body(s.UpdateConnectionBody) },
  responses: {
    200: json(s.UpdateConnectionResult, "Updated"),
    ...errors(400, ...session, 404, 409),
  },
});

export const deleteConnection = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/connections/{connectionId}",
  tags: ["Authentication"],
  summary: "Delete the connection and its tokens (admin). Refused while endpoints use it",
  ...admin(),
  request: { params: s.ConnectionParams },
  responses: { 200: json(s.Ok, "Deleted"), ...errors(...session, 404, 409) },
});

export const authorizeConnection = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/connections/{connectionId}/authorize",
  tags: ["Authentication"],
  summary:
    "Start the OAuth sign-in (admin): returns the provider's authorize URL (valid 30 minutes). Open it on any device and approve; the newest link wins. Signing in again reauthorizes every endpoint that uses the connection.",
  ...admin(),
  request: { params: s.ConnectionParams },
  responses: { 200: json(s.AuthorizeSchema, "Authorize URL"), ...errors(400, ...session, 404) },
});

export const getSignInStatus = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/connections/{connectionId}/status",
  tags: ["Authentication"],
  summary:
    "Where the newest OAuth sign-in stands (admin): none, waiting, connected, failed or expired. Poll it while the sign-in is open on any device",
  ...admin(),
  request: { params: s.ConnectionParams },
  responses: { 200: json(s.SignInStatusSchema, "Sign-in status"), ...errors(...session, 404) },
});

export const testConnection = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/connections/{connectionId}/test",
  tags: ["Authentication"],
  summary:
    'Call the provider\'s "who am I" path (settings: testPath, under the allowed upstream URL) with the stored token',
  ...member(),
  request: { params: s.ConnectionParams },
  responses: {
    200: json(s.TestResultSchema, "Upstream result"),
    ...errors(...session, 404, 409, 502),
  },
});

export const refreshConnection = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/connections/{connectionId}/refresh",
  tags: ["Authentication"],
  summary: "Refresh the token now (admin)",
  ...admin(),
  request: { params: s.ConnectionParams },
  responses: {
    200: json(s.ConnectionRecordSchema, "Refreshed"),
    ...errors(...session, 404, 409, 502),
  },
});

export const disconnectConnection = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/connections/{connectionId}/disconnect",
  tags: ["Authentication"],
  summary:
    "Delete the tokens; status back to ready (admin). Endpoints that use it stop working until it is authorized again",
  ...admin(),
  request: { params: s.ConnectionParams },
  responses: { 200: json(s.ConnectionRecordSchema, "Disconnected"), ...errors(...session, 404) },
});

// ── Gateway keys ─────────────────────────────────────────────────────────────

export const listGateways = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/gateways",
  tags: ["Gateways"],
  summary: "List gateways and their endpoint and key assignments",
  ...member(),
  request: { params: s.TeamParams },
  responses: { 200: json(z.array(w.Gateway), "Success"), ...errors(400, ...session, 404, 409) },
});

export const gatewayNetwork = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/gateways/network",
  tags: ["Gateways"],
  summary: "Key, gateway, endpoint and upstream authentication relationships",
  ...member(),
  request: { params: s.TeamParams, query: s.GatewayQuery },
  responses: { 200: json(w.Network, "Success"), ...errors(400, ...session, 404, 409) },
});

export const createGateway = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/gateways",
  tags: ["Gateways"],
  summary: "Create a gateway with optional assignments",
  ...admin(),
  request: { params: s.TeamParams, ...body(w.Create) },
  responses: { 201: json(w.Gateway, "Success"), ...errors(400, ...session, 404, 409) },
});

export const updateGateway = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/gateways/{gatewayId}",
  tags: ["Gateways"],
  summary: "Rename a gateway or replace the supplied assignments",
  ...admin(),
  request: { params: w.Params, ...body(w.Update) },
  responses: { 200: json(w.Gateway, "Success"), ...errors(400, ...session, 404, 409) },
});

export const assignEndpoint = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/integrations/{integrationId}/gateways",
  tags: ["Gateways"],
  summary: "Replace the gateways serving an endpoint",
  ...admin(),
  request: { params: s.IntegrationParams, ...body(w.Assign) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const assignKey = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/keys/{keyId}/gateways",
  tags: ["Gateways"],
  summary: "Replace the gateways accepting a key without changing its scope",
  ...admin(),
  request: { params: s.KeyParams, ...body(w.Assign) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const listKeys = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/keys",
  tags: ["Gateway keys"],
  summary: "Gateway keys (prefix, scope, last used)",
  ...member(),
  request: { params: s.TeamParams },
  responses: { 200: json(z.array(s.GatewayKeySchema), "Keys"), ...errors(...session, 404) },
});

export const createKey = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/keys",
  tags: ["Gateway keys"],
  summary: "Create a key for all integrations or one (admin); the secret is returned once",
  ...admin(),
  request: { params: s.TeamParams, ...body(s.CreateKeyBody) },
  responses: { 201: json(s.CreatedKeySchema, "Created"), ...errors(400, ...session, 404) },
});

export const revealKey = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/keys/{keyId}/reveal",
  tags: ["Gateway keys"],
  summary: "Full key for copying (admin; keys created since copy support)",
  ...admin(),
  request: { params: s.KeyParams },
  responses: { 200: json(s.RevealedKeySchema, "Key"), ...errors(...session, 404) },
});

export const deleteKey = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/keys/{keyId}",
  tags: ["Gateway keys"],
  summary: "Delete; calls with it fail at once (admin)",
  ...admin(),
  request: { params: s.KeyParams },
  responses: { 200: json(s.Ok, "Deleted"), ...errors(...session, 404) },
});

// ── Analytics (Workers Analytics Engine) ─────────────────────────────────────

export const teamAnalytics = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/analytics",
  tags: ["Analytics"],
  summary: "Team router traffic, with a series per integration",
  ...member(),
  request: { params: s.TeamParams, query: s.TeamTrafficQuery },
  responses: {
    200: json(
      s.TeamAnalyticsSchema.partial({
        buckets: true,
        totals: true,
        integrations: true,
        gateways: true,
      }),
      "Selected series or complete analytics when section is omitted",
    ),
    ...errors(400, ...session, 404),
  },
});

export const networkMap = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/network",
  tags: ["Analytics"],
  summary:
    "Network map: clients (gateway keys) → gateway → endpoints, with traffic per node and per edge (at most 6 per side)",
  ...member(),
  request: { params: s.TeamParams, query: s.AnalyticsQuery },
  responses: { 200: json(s.NetworkMapSchema, "Network map"), ...errors(...session, 404) },
});

export const listApis = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/apis",
  tags: ["Analytics"],
  summary: "Stats per API (method + path), optionally for one integration",
  ...member(),
  request: { params: s.TeamParams, query: s.ScopedAnalyticsQuery },
  responses: { 200: json(s.ApiStatsSchema, "APIs"), ...errors(400, ...session, 404) },
});

export const listLogs = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/logs",
  tags: ["Analytics"],
  summary: "Router calls, newest first, with a volume histogram",
  ...member(),
  request: { params: s.TeamParams, query: s.LogsQuery },
  responses: {
    200: json(
      s.RequestLogsSchema.partial({ entries: true, volume: true }),
      "Selected log data or both when section is omitted",
    ),
    ...errors(400, ...session, 404),
  },
});

// ── Path groups ──────────────────────────────────────────────────────────────

export const listGroups = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/groups",
  tags: ["Path groups"],
  summary: "Path groups (rules that fold paths such as /task/8841/dessert into one route)",
  ...member(),
  request: { params: s.TeamParams },
  responses: {
    200: json(g.GroupListSchema, "Groups, oldest first (the first match wins)"),
    ...errors(...session, 404),
  },
});

export const createGroup = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/groups",
  tags: ["Path groups"],
  summary: "Create a path group (admin); optionally regroup retained traffic",
  ...admin(),
  request: { params: s.TeamParams, ...body(g.CreateGroupBody) },
  responses: { 201: json(g.GroupSchema, "Created"), ...errors(400, ...session, 404, 409) },
});

export const deleteGroup = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/groups/{groupId}",
  tags: ["Path groups"],
  summary: "Remove a path group (admin); its paths return to automatic grouping",
  ...admin(),
  request: { params: g.GroupParams },
  responses: { 200: json(s.Ok, "Removed"), ...errors(...session, 404) },
});

export const previewGroup = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/groups/preview",
  tags: ["Path groups"],
  summary:
    "Preview a rule against recent traffic: matches, non-matches and overlaps. Saves nothing",
  ...member(),
  request: { params: s.TeamParams, ...body(g.PreviewGroupBody) },
  responses: { 200: json(g.GroupPreviewSchema, "Preview"), ...errors(400, ...session, 404) },
});

export const suggestGroup = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/groups/suggest",
  tags: ["Path groups"],
  summary:
    "Draft a rule from 3 to 5 sample paths, or from a description with AI (admin). Saves nothing; review the draft with preview",
  ...admin(),
  request: { params: s.TeamParams, ...body(g.SuggestGroupBody) },
  responses: {
    200: json(g.GroupSuggestionSchema, "Draft"),
    ...errors(400, ...session, 404, 502, 503),
  },
});

// ── Activity ─────────────────────────────────────────────────────────────────

export const listActivity = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/activity",
  tags: ["Activity"],
  summary:
    "Team activity log, newest first: people, the hourly cron job and gateway calls (token refreshes)",
  ...member(),
  request: { params: s.TeamParams, query: a.ActivityQuery },
  responses: { 200: json(a.ActivityPageSchema, "Events"), ...errors(400, ...session, 404) },
});

// ── Domains (team domain {slug}.apigate.dev + custom domains) ───────────────

export const domainAddress = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/domains/address",
  tags: ["Domains"],
  summary: "Default gateway address and current router origin",
  description:
    "nextAllowedAt is the first time this address can change, in epoch milliseconds, or null when editable.",
  ...timedMember(),
  request: { params: s.TeamParams, query: s.GatewayQuery },
  responses: { 200: json(d.AddressSchema, "Success"), ...errors(400, ...session, 404) },
});

export const customDomains = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/domains/custom",
  tags: ["Domains"],
  summary: "Custom domains, primary host and gateway limit",
  ...timedMember(),
  request: { params: s.TeamParams, query: s.GatewayQuery },
  responses: { 200: json(d.CustomDomainsSchema, "Success"), ...errors(400, ...session, 404) },
});

export const listDomains = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/domains",
  tags: ["Domains"],
  summary: "Team domain, primary host and custom domains with their status",
  ...member(),
  request: { params: s.TeamParams, query: s.GatewayQuery },
  responses: { 200: json(d.TeamDomainsSchema, "Domains"), ...errors(...session, 404) },
});

export const checkSlug = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/domains/slug-check",
  tags: ["Domains"],
  summary: "Check syntax, reserved names and availability of a gateway address",
  ...timedAdmin(),
  request: { params: s.TeamParams, query: d.SlugQuery.extend(s.GatewayQuery.shape) },
  responses: { 200: json(d.SlugCheckSchema, "Result"), ...errors(400, ...session, 404) },
});

export const changeSlug = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/domains/slug",
  tags: ["Domains"],
  summary: "Change the address once per 24 hours. The old host stops working immediately.",
  description:
    "Check the old and new hosts first. A blocked change returns 429 with Retry-After in seconds and error.nextAllowedAt in epoch milliseconds.",
  ...timedAdmin(),
  request: { params: s.TeamParams, query: s.GatewayQuery, ...body(d.SlugBody) },
  responses: {
    200: json(d.TeamDomainsSchema, "Domains"),
    429: {
      ...json(d.CooldownSchema, "Address changed in the last 24 hours"),
      headers: {
        "Retry-After": {
          description: "Seconds until the address can change",
          schema: { type: "integer" },
        },
      },
    },
    ...errors(400, ...session, 404, 409),
  },
});

export const addDomain = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/domains",
  tags: ["Domains"],
  summary: "Add a custom domain (registers it in Cloudflare for SaaS); CNAME it to the cnameTarget",
  ...admin(),
  request: { params: s.TeamParams, query: s.GatewayQuery, ...body(d.AddDomainBody) },
  responses: {
    201: json(d.CustomDomainSchema, "Added"),
    ...errors(400, ...session, 404, 409, 502),
  },
});

export const checkDomain = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/domains/{domainId}/check",
  tags: ["Domains"],
  summary: "Refresh a custom domain's status from Cloudflare",
  ...admin(),
  request: { params: d.DomainParams, query: s.GatewayQuery },
  responses: { 200: json(d.CustomDomainSchema, "Domain"), ...errors(...session, 404, 502) },
});

export const setPrimaryDomain = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/domains/{domainId}/primary",
  tags: ["Domains"],
  summary: "Use this active custom domain in router URLs",
  ...admin(),
  request: { params: d.DomainParams, query: s.GatewayQuery },
  responses: { 200: json(d.TeamDomainsSchema, "Domains"), ...errors(...session, 404, 409) },
});

export const clearPrimaryDomain = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/domains/primary",
  tags: ["Domains"],
  summary: "Use the team domain in router URLs again",
  ...admin(),
  request: { params: s.TeamParams, query: s.GatewayQuery },
  responses: { 200: json(d.TeamDomainsSchema, "Domains"), ...errors(...session, 404) },
});

export const removeDomain = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/domains/{domainId}",
  tags: ["Domains"],
  summary: "Remove a custom domain from Cloudflare and the team",
  ...admin(),
  request: { params: d.DomainParams, query: s.GatewayQuery },
  responses: { 200: json(s.Ok, "Removed"), ...errors(...session, 404, 502) },
});

// ── Gateway endpoints (per integration, outside /api) ────────────────────────

export const oauthCallback = createRoute({
  method: "get",
  path: "/{teamId}/{connectionId}/api/callback",
  tags: ["Gateway"],
  summary:
    "OAuth callback (provider redirect). Swaps the authorization code for tokens, then sends the browser to the public completion page.",
  request: { params: s.ConnectionParams, query: s.CallbackQuery },
  responses: {
    ...errors(503),
    302: {
      description:
        'Redirect to the public completion page, /connect/done on the app host (?ok=1 once connected). The page shows only "Waiting for connection" or "Connected"; whether sign-in succeeded or failed shows on the original setup page.',
    },
  },
});

/** Documentation only: the router accepts every method (GET, POST, PUT, PATCH, DELETE, …). See worker/gateway/router.ts. */
export const routerDoc = createRoute({
  method: "post",
  path: "/{teamId}/{integrationId}/api/router/{path}",
  tags: ["Gateway"],
  summary:
    "Router: any method. Forwards to {upstreamUrl}/{path}, signed with the connection's access token when the endpoint has one.",
  description:
    "Send `Authorization: Bearer sgw_…` (a gateway key). The gateway removes your Authorization and cookies, adds `Authorization: Bearer <access token>` when the endpoint uses a connection (and the client ID header when `apiKeyHeader` is set), and streams the response back. The endpoint's settings apply: method, timeout (504 when the upstream sends no headers in time), rate limit (429) and browser origins (CORS). On an upstream 401 it refreshes the token once and retries (bodies up to 1 MB).",
  request: {
    params: s.IntegrationParams.extend({ path: z.string().openapi({ example: "v1/me" }) }),
  },
  security: gatewayKeyAuth,
  responses: {
    200: { description: "Upstream response, unchanged" },
    ...errors(401, 404, 409, 502, 503),
    405: json(s.ErrorSchema, "Error"),
    429: json(s.ErrorSchema, "Error"),
    504: json(s.ErrorSchema, "Error"),
  },
});

export const usersList = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/users",
  tags: ["Users"],
  summary: "Profiles in recent activity order. Search within each page and follow next until null.",
  ...member(),
  request: { params: s.TeamParams, query: identity.listQuery },
  responses: { 200: json(identity.directory, "Success"), ...errors(400, ...session, 404, 409) },
});

export const usersGet = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/users/{profileId}",
  tags: ["Users"],
  summary:
    "Profile and usage. Activity pages have 25 requests. Omit section for the complete profile with the latest 100 matching requests.",
  ...member(),
  request: { params: identity.params, query: identity.filters },
  responses: {
    200: json(
      identity.detail
        .partial()
        .extend({ days: z.number(), next: z.number().nullable().optional() }),
      "Selected profile data or complete detail",
    ),
    ...errors(400, ...session, 404, 409),
  },
});

export const usersDelete = createRoute({
  method: "delete",
  path: "/api/teams/{teamId}/users/{profileId}",
  tags: ["Users"],
  summary: "Erase a profile and its retained activity (admin)",
  ...admin(),
  request: { params: identity.params },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const usersRetention = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/users",
  tags: ["Users"],
  summary: "Set team profile retention and purge older observations (admin)",
  ...admin(),
  request: { params: s.TeamParams, ...body(identity.retention) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const identityGet = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/integrations/{integrationId}/identity",
  tags: ["Users"],
  summary: "Endpoint identity mapping and change history (admin)",
  ...admin(),
  request: { params: s.IntegrationParams },
  responses: { 200: json(identity.settings, "Success"), ...errors(400, ...session, 404, 409) },
});

export const identitySet = createRoute({
  method: "put",
  path: "/api/teams/{teamId}/integrations/{integrationId}/identity",
  tags: ["Users"],
  summary: "Replace an endpoint identity rule with revision check (admin)",
  ...admin(),
  request: { params: s.IntegrationParams, ...body(identity.save) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const identityPreview = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/integrations/{integrationId}/identity/preview",
  tags: ["Users"],
  summary: "Validate a mapping against a redacted example (admin)",
  ...admin(),
  request: { params: s.IntegrationParams, ...body(identity.preview) },
  responses: { 200: json(identity.sample, "Success"), ...errors(400, ...session, 404, 409) },
});

export const discoverySettings = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/discovery/settings",
  tags: ["API discovery"],
  summary: "Team automatic grouping and last review without traffic metrics",
  ...timedMember(),
  request: { params: s.TeamParams },
  responses: { 200: json(discovery.grouping, "Success"), ...errors(400, ...session, 404) },
});

export const discoveryGroups = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/discovery/groups",
  tags: ["API discovery"],
  summary: "Endpoint groups and API metrics for the last 24 hours, 25 endpoints per page",
  ...timedMember(),
  request: { params: s.TeamParams, query: discovery.page },
  responses: { 200: json(discovery.groups, "Success"), ...errors(400, ...session, 404) },
});

export const listDiscovery = createRoute({
  method: "get",
  path: "/api/teams/{teamId}/discovery",
  tags: ["API discovery"],
  summary: "Discovered API groups and routes over the last 24 hours",
  ...member(),
  request: { params: s.TeamParams, query: discovery.scope },
  responses: { 200: json(discovery.report, "Success"), ...errors(400, ...session, 404, 409) },
});

export const setDiscovery = createRoute({
  method: "patch",
  path: "/api/teams/{teamId}/discovery",
  tags: ["API discovery"],
  summary: "Pause or resume team-wide automatic grouping (admin)",
  ...admin(),
  request: { params: s.TeamParams, ...body(discovery.settings) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const createFamily = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/discovery/groups",
  tags: ["API discovery"],
  summary: "Create an endpoint API group and optionally include matching ungrouped routes (admin)",
  ...admin(),
  request: { params: s.TeamParams, ...body(discovery.create) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});

export const assignApis = createRoute({
  method: "post",
  path: "/api/teams/{teamId}/discovery/assign",
  tags: ["API discovery"],
  summary: "Assign up to 100 ungrouped APIs to an endpoint group (admin)",
  ...admin(),
  request: { params: s.TeamParams, ...body(discovery.assign) },
  responses: { 200: json(s.Ok, "Success"), ...errors(400, ...session, 404, 409) },
});
