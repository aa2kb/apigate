import { z } from "@hono/zod-openapi";

import {
  Role,
  TeamId,
  IntegrationId,
  ConnectionId,
  InvitationId,
  KeyId,
  UserId,
  Time,
} from "./schema-fields";
import {
  RouteMethodField,
  RoutePathField,
  TimeoutField,
  RateLimitField,
  OriginsField,
  LogField,
} from "./schemas-routing";
import { TransformSchema } from "./schemas-rules";

export const ErrorSchema = z
  .object({ error: z.object({ code: z.string(), message: z.string() }) })
  .openapi("Error");

export const Ok = z.object({ ok: z.literal(true) }).openapi("Ok");

export const UserSchema = z
  .object({
    id: UserId,
    email: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    imageUrl: z.string().nullable(),
  })
  .openapi("User");

export const TeamSchema = z
  .object({ id: TeamId, name: z.string(), isPersonal: z.boolean(), role: Role, createdAt: Time })
  .openapi("Team");

export const InvitationSchema = z
  .object({
    id: InvitationId,
    teamId: TeamId,
    teamName: z.string(),
    email: z.string(),
    role: z.enum(["admin", "member"]),
    invitedByName: z.string(),
    status: z.enum(["pending", "accepted", "declined", "revoked", "expired"]),
    createdAt: Time,
    expiresAt: Time,
  })
  .openapi("Invitation");

export const AvatarSchema = z
  .object({ imageUrl: z.string().openapi({ example: "/api/avatars/us_…/….webp" }) })
  .openapi("Avatar");

export const MeSchema = z
  .object({ user: UserSchema, teams: z.array(TeamSchema), invitations: z.array(InvitationSchema) })
  .openapi("Me");

export const OnboardingSchema = z
  .object({
    teams: z.array(TeamSchema),
    invitations: z.array(InvitationSchema),
    createdTeam: TeamSchema.nullable().openapi({
      description: "The personal team, when it was just created",
    }),
  })
  .openapi("Onboarding");

export const MemberSchema = z
  .object({
    userId: UserId,
    email: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    imageUrl: z.string().nullable(),
    role: Role,
    joinedAt: Time,
  })
  .openapi("Member");

export const IntegrationSchema = z
  .object({
    id: IntegrationId,
    teamId: TeamId,
    name: z.string(),
    status: z.enum(["draft", "ready", "connected", "needs_reconnect"]).openapi({
      description:
        "draft: no destination or connection incomplete. ready: the connection isn't signed in yet. connected: usable (also for a public upstream). needs_reconnect: the connection's sign-in expired",
    }),
    authentication: z.enum(["none", "oauth", "api_key", "bearer", "basic"]).openapi({
      description:
        "none: public upstream, callers still need a gateway key. oauth, api_key, bearer or basic: the kind of the reusable connection that signs requests to the origin",
    }),
    upstreamUrl: z.string().nullable().openapi({ example: "https://api.acme.com/v1/invoices" }),
    connectionId: ConnectionId.nullable(),
    connection: z
      .object({
        id: ConnectionId,
        name: z.string(),
        provider: z.string(),
        status: z.enum(["draft", "ready", "connected", "needs_reconnect"]),
        allowedHost: z.string().nullable(),
      })
      .nullable(),
    routeMethod: RouteMethodField,
    routePath: RoutePathField,
    timeoutSeconds: TimeoutField,
    rateLimitPerMinute: RateLimitField,
    allowedOrigins: OriginsField,
    logRequests: LogField,
    transform: TransformSchema,
    routerUrl: z.string().openapi({ example: "https://acme.apigate.dev/in_…/api/router" }),
    routeUrl: z.string().nullable().openapi({ example: "https://acme.apigate.dev/invoices" }),
    createdAt: Time,
    updatedAt: Time,
    lastUsedAt: Time.nullable(),
  })
  .openapi("Integration");

export const ConnectionSummarySchema = z
  .object({ id: IntegrationId, name: z.string() })
  .openapi("ConnectionEndpoint");

export const ConnectionRecordSchema = z
  .object({
    id: ConnectionId,
    teamId: TeamId,
    provider: z.string(),
    name: z.string(),
    status: z.enum(["draft", "ready", "connected", "needs_reconnect"]),
    clientIdHint: z.string().nullable(),
    clientIdLength: z.number().int().nullable(),
    clientSecretLength: z.number().int().nullable(),
    hasClientSecret: z.boolean(),
    providerConfig: z.record(z.string(), z.string()).nullable(),
    allowedHost: z.string().nullable().openapi({
      description:
        "Host of the allowed upstream URL: endpoints that use this connection must send to it",
      example: "api.acme.com",
    }),
    scope: z.string().nullable(),
    account: z
      .object({
        userId: z.string().nullable(),
        name: z.string().nullable(),
        email: z.string().nullable(),
      })
      .nullable(),
    callbackUrl: z.string().openapi({ example: "https://apigate.dev/tm_…/cn_…/api/callback" }),
    token: z
      .object({
        expiresAt: Time,
        refreshedAt: Time,
        refreshFailures: z.number().int(),
        lastError: z.string().nullable(),
      })
      .nullable(),
    endpoints: z
      .array(ConnectionSummarySchema)
      .openapi({ description: "The endpoints that use this connection" }),
    createdAt: Time,
    updatedAt: Time,
    connectedAt: Time.nullable(),
    lastUsedAt: Time.nullable(),
  })
  .openapi("OAuthConnection");

export const UpdateConnectionResult = z
  .object({
    connection: ConnectionRecordSchema,
    disconnected: z.boolean().openapi({
      description:
        "Credentials changed, so the tokens were deleted and every endpoint that uses the connection needs a new sign-in",
    }),
  })
  .openapi("UpdateConnectionResult");

export const SignInStatusSchema = z
  .object({
    status: z.enum(["none", "waiting", "connected", "failed", "expired"]),
    error: z.string().nullable().openapi({ description: "Why the sign-in failed" }),
    expiresAt: z.number().int().nullable(),
  })
  .openapi("SignInStatus");

export const GatewayKeySchema = z
  .object({
    id: KeyId,
    teamId: TeamId,
    integrationId: IntegrationId.nullable(),
    name: z.string(),
    prefix: z.string(),
    createdBy: UserId,
    createdAt: Time,
    expiresAt: Time.nullable(),
    lastUsedAt: Time.nullable(),
    revokedAt: Time.nullable(),
    copyable: z.boolean().openapi({
      description: "The full key can be copied again (keys created since copy support)",
    }),
  })
  .openapi("GatewayKey");

export const CreatedKeySchema = z
  .object({
    key: z.string().openapi({ description: "Shown once. Send as Authorization: Bearer <key>." }),
    record: GatewayKeySchema,
  })
  .openapi("CreatedGatewayKey");
