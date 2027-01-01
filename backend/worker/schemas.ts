/** Request and response schemas used by worker/routes.ts and worker/api/ (also the OpenAPI components). */
import { z } from "@hono/zod-openapi";

const id = (prefix: string, example: string): z.ZodString =>
  z
    .string()
    .regex(new RegExp(`^${prefix}_[0-9a-z]{16}$`))
    .openapi({ example });

export const TeamId = id("tm", "tm_8f2k3j9d0s1a7q4w");
export const IntegrationId = id("in", "in_3jd9s0a8f7g6h5k4");
export const ConnectionId = z
  .string()
  .regex(/^(cn|in)_[0-9a-z]{16}$/)
  .openapi({
    example: "cn_7h2k9s3d8f1g5j4l",
    description:
      "cn_… for connections created now; in_… for a connection that came from an endpoint created before connections existed",
  });
export const InvitationId = id("ti", "ti_0a9s8d7f6g5h4j3k");
export const KeyId = id("gk", "gk_1q2w3e4r5t6y7u8i");
export const UserId = id("us", "us_z9x8c7v6b5n4m3l2");
export const TokenId = id("at", "at_5t4r3e2w1q0p9o8i");
const Time = z
  .number()
  .int()
  .openapi({ description: "Epoch milliseconds", example: 1_796_400_000_000 });
const Role = z.enum(["owner", "admin", "member"]);

export const ErrorSchema = z
  .object({ error: z.object({ code: z.string(), message: z.string() }) })
  .openapi("Error");

export const Ok = z.object({ ok: z.literal(true) }).openapi("Ok");

export const HealthSchema = z
  .object({ status: z.enum(["ok", "degraded"]), database: z.boolean() })
  .openapi("Health");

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

export const TeamNameBody = z
  .object({ name: z.string().trim().min(1).max(80) })
  .openapi("TeamName");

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

export const RoleBody = z.object({ role: Role }).openapi("RoleChange");

export const InviteBody = z
  .object({ email: z.email().max(254), role: z.enum(["admin", "member"]).default("member") })
  .openapi("InviteRequest");

export const ProviderSchema = z
  .object({
    id: z.string(),
    label: z.string(),
    fields: z.array(
      z.object({
        name: z.string(),
        label: z.string(),
        type: z.enum(["text", "secret", "url"]),
        required: z.boolean(),
        help: z.string().optional(),
        placeholder: z.string().optional(),
      }),
    ),
  })
  .openapi("Provider");

const RouteMethod = z.enum(["ANY", "GET", "POST", "PUT", "PATCH", "DELETE"]);
const RouteMethodField = RouteMethod.openapi({
  description: "Method the endpoint accepts; ANY accepts every method",
  example: "GET",
});
const RoutePathField = z.string().max(200).nullable().openapi({
  description:
    "Path on the team's domain that serves like the router URL, e.g. /invoices. Null or / means none",
  example: "/invoices",
});
const TimeoutField = z.number().int().min(1).max(120).openapi({
  description:
    "Seconds to wait for the upstream's response headers (1-120). The body can stream for longer",
  example: 30,
});
const RateLimitField = z
  .number()
  .int()
  .min(0)
  .max(100_000)
  .openapi({ description: "Requests per minute for this endpoint; 0 means no limit", example: 0 });
const OriginsField = z
  .array(z.string().max(200))
  .max(20)
  .openapi({
    description:
      "Browser origins allowed to call the endpoint (CORS), e.g. https://app.example.com",
    example: ["https://app.example.com"],
  });
const LogField = z.boolean().openapi({
  description: "Record request metadata (method, path, status, timing) in analytics and logs",
});

const RuleSourceField = z.enum(["custom", "id", "time"]).openapi({
  description:
    "Where the value comes from: custom (the value field), id (the request ID, the same in both directions) or time (current time in UTC, ISO 8601)",
});

export const HeaderRuleSchema = z
  .object({
    action: z
      .enum(["set", "remove"])
      .openapi({ description: "set adds or overwrites the header; remove deletes it" }),
    name: z.string().trim().min(1).max(128).openapi({
      description:
        "Header name, matched case-insensitively. Gateway, authentication and transport headers are protected",
      example: "X-Region",
    }),
    value: z
      .string()
      .max(4096)
      .default("")
      .openapi({ description: "Custom value (when source is custom)", example: "us-east" }),
    source: RuleSourceField.default("custom"),
  })
  .openapi("HeaderRule");

export const BodyRuleSchema = z
  .object({
    action: z.enum(["replace", "append", "create"]).openapi({
      description:
        "replace changes an existing value; append adds to an existing array; create adds a new key to an existing object",
    }),
    path: z.string().trim().min(1).max(300).openapi({
      description:
        "Dot path to the value, using keys and array positions, e.g. metadata.tags or items.0.name",
      example: "metadata.requestId",
    }),
    value: z.string().max(16_384).default("").openapi({
      description:
        'Custom value as JSON text (when source is custom): "text" with quotes, 42, true, null, [] or {}',
      example: '"eu"',
    }),
    source: RuleSourceField.default("custom"),
  })
  .openapi("BodyRule");

const DirectionRulesSchema = z.object({
  headers: z.array(HeaderRuleSchema).max(50),
  body: z.array(BodyRuleSchema).max(50),
});

export const TransformSchema = z
  .object({
    request: DirectionRulesSchema.openapi({
      description: "Rules for the request the gateway sends to the origin",
    }),
    response: DirectionRulesSchema.openapi({
      description: "Rules for the response the gateway returns to the caller",
    }),
  })
  .openapi("Transform", {
    description:
      "Header and JSON rules for both directions. Body rules apply in order; non-JSON bodies pass through unchanged",
  });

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

export const CreateIntegrationBody = z
  .object({
    upstreamUrl: z.string().trim().min(1).max(2000).openapi({
      description:
        "Where the endpoint forwards to: an https:// URL. The request path after /api/router is appended to it",
      example: "https://api.acme.com/v1",
    }),
    name: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .optional()
      .openapi({ description: "Defaults to the last path segment of the URL, else its host" }),
    connectionId: ConnectionId.nullable().optional().openapi({
      description:
        "A connected connection (OAuth, API key, Bearer or Basic) allowed for this destination (same host). Null or left out: a public upstream without authentication",
    }),
    routeMethod: RouteMethodField.optional(),
    routePath: RoutePathField.optional(),
    timeoutSeconds: TimeoutField.optional(),
    rateLimitPerMinute: RateLimitField.optional(),
    allowedOrigins: OriginsField.optional(),
    logRequests: LogField.optional(),
    transform: TransformSchema.optional().openapi({
      description: "Request and response rules for the new endpoint",
    }),
  })
  .openapi("CreateIntegration");

export const UpdateIntegrationBody = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    upstreamUrl: z.string().trim().min(1).max(2000).optional(),
    connectionId: ConnectionId.nullable()
      .optional()
      .openapi({ description: "Null removes the authentication (a public upstream)" }),
    routeMethod: RouteMethodField.optional(),
    routePath: RoutePathField.optional(),
    timeoutSeconds: TimeoutField.optional(),
    rateLimitPerMinute: RateLimitField.optional(),
    allowedOrigins: OriginsField.optional(),
    logRequests: LogField.optional(),
    transform: TransformSchema.optional().openapi({
      description: "Replaces all rules of the endpoint; leave it out to keep them",
    }),
  })
  .openapi("UpdateIntegration");

const PreviewSideSchema = z.object({
  headers: z.record(z.string(), z.string()).openapi({ description: "Header names in lower case" }),
  body: z.string().nullable(),
});
const RuleResultSchema = z.object({
  index: z.number().int().openapi({ description: "Position of the rule in its list" }),
  status: z.enum(["applied", "skipped"]),
  reason: z.string().optional().openapi({ description: "Why a rule was skipped" }),
});

export const TransformPreviewBody = z
  .object({
    direction: z.enum(["request", "response"]).openapi({
      description:
        "request: what the gateway sends to the origin. response: what it returns to the caller",
    }),
    transform: TransformSchema.optional().openapi({
      description: "Rules to try (a draft). The endpoint's saved rules when left out",
    }),
    headers: z
      .record(z.string().max(128), z.string().max(4096))
      .optional()
      .openapi({ description: "Sample headers. A standard sample when left out" }),
    body: z
      .string()
      .max(65_536)
      .optional()
      .openapi({ description: "Sample body as text. A standard sample when left out" }),
    requestId: z
      .string()
      .regex(/^[0-9a-zA-Z]{4,32}$/)
      .optional()
      .openapi({
        description:
          "Use the same request ID for the request and response previews. Generated when left out",
      }),
  })
  .openapi("TransformPreviewRequest");

export const TransformPreviewSchema = z
  .object({
    direction: z.enum(["request", "response"]),
    requestId: z.string().openapi({
      description:
        "The request ID the Request ID rules used: one per call, shared by both directions",
    }),
    time: z.string().openapi({
      description: "The UTC time the Current time rules used (ISO 8601)",
      example: "2026-12-15T10:30:00.000Z",
    }),
    before: PreviewSideSchema,
    after: PreviewSideSchema.openapi({ description: "Credentials are masked and never shown" }),
    results: z.object({ headers: z.array(RuleResultSchema), body: z.array(RuleResultSchema) }),
    issues: z.array(z.object({ where: z.string(), message: z.string() })).openapi({
      description:
        "Rules that are not valid; they are skipped in the preview and refused when saved",
    }),
    note: z.string().nullable(),
  })
  .openapi("TransformPreview");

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

export const CreateConnectionBody = z
  .object({
    name: z.string().trim().min(1).max(80),
    provider: z.enum(["oauth2", "api_key", "bearer", "basic"]).optional().openapi({
      description:
        "oauth2 (default) needs a sign-in. api_key (secret in the header named in providerConfig.headerName), bearer (secret is the token) and basic (clientId is the user name, clientSecret the password) are ready at once. All saved credentials need providerConfig.apiBaseUrl: the only destination they are sent to",
    }),
    clientId: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .openapi({ description: "OAuth client ID, or the user name for basic" }),
    clientSecret: z.string().min(1).max(500).optional().openapi({
      description:
        "OAuth client secret, API key, token or password (write-only; rotate by sending a new one)",
    }),
    providerConfig: z.record(z.string(), z.string().max(500)).nullable().optional().openapi({
      description:
        "OAuth: authorizeUrl, tokenUrl, apiBaseUrl (the allowed upstream URL), scope, clientAuth, apiKeyHeader, testPath. api_key, bearer, basic: apiBaseUrl, and headerName for api_key",
    }),
  })
  .openapi("CreateConnection");

export const UpdateConnectionBody = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    clientId: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .openapi({ description: "OAuth client ID, or the user name for basic" }),
    clientSecret: z.string().min(1).max(500).optional().openapi({
      description:
        "OAuth client secret, API key, token or password (write-only). For a saved credential this rotates it without any sign-in",
    }),
    providerConfig: z.record(z.string(), z.string().max(500)).nullable().optional().openapi({
      description:
        "OAuth: authorizeUrl, tokenUrl, apiBaseUrl (the allowed upstream URL), scope, clientAuth, apiKeyHeader, testPath. api_key, bearer, basic: apiBaseUrl, and headerName for api_key",
    }),
  })
  .openapi("UpdateConnection");

export const UpdateConnectionResult = z
  .object({
    connection: ConnectionRecordSchema,
    disconnected: z.boolean().openapi({
      description:
        "Credentials changed, so the tokens were deleted and every endpoint that uses the connection needs a new sign-in",
    }),
  })
  .openapi("UpdateConnectionResult");

export const AuthorizeSchema = z
  .object({
    authorizeUrl: z.string(),
    expiresAt: z.number().int().openapi({ description: "When the link stops working (epoch ms)" }),
  })
  .openapi("Authorize");

export const SignInStatusSchema = z
  .object({
    status: z.enum(["none", "waiting", "connected", "failed", "expired"]),
    error: z.string().nullable().openapi({ description: "Why the sign-in failed" }),
    expiresAt: z.number().int().nullable(),
  })
  .openapi("SignInStatus");

export const TestResultSchema = z
  .object({ ok: z.boolean(), status: z.number().int(), body: z.unknown() })
  .openapi("ConnectionTest");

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

export const RevealedKeySchema = z.object({ key: z.string() }).openapi("RevealedGatewayKey");

export const CreateKeyBody = z
  .object({
    name: z.string().trim().min(1).max(80),
    integrationId: IntegrationId.nullable().default(null),
    expiresAt: Time.nullable().default(null),
  })
  .openapi("CreateGatewayKey");

export const CreatedKeySchema = z
  .object({
    key: z.string().openapi({ description: "Shown once. Send as Authorization: Bearer <key>." }),
    record: GatewayKeySchema,
  })
  .openapi("CreatedGatewayKey");

export const ApiTokenSchema = z
  .object({
    id: TokenId,
    userId: UserId,
    name: z.string(),
    prefix: z.string(),
    createdAt: Time,
    expiresAt: Time.nullable(),
    lastUsedAt: Time.nullable(),
  })
  .openapi("ApiToken");

export const CreateApiTokenBody = z
  .object({ name: z.string().trim().min(1).max(80), expiresAt: Time.nullable().default(null) })
  .openapi("CreateApiToken");

export const CreatedApiTokenSchema = z
  .object({
    token: z.string().openapi({
      description:
        "Shown once. Send as Authorization: Bearer <token>, or set APIGATE_TOKEN for the CLI.",
    }),
    record: ApiTokenSchema,
  })
  .openapi("CreatedApiToken");

export const TokenParams = z.object({ tokenId: TokenId });
export const TeamParams = z.object({ teamId: TeamId });
export const IntegrationParams = z.object({ teamId: TeamId, integrationId: IntegrationId });
export const ConnectionParams = z.object({ teamId: TeamId, connectionId: ConnectionId });
export const MemberParams = z.object({ teamId: TeamId, userId: UserId });
export const TeamInvitationParams = z.object({ teamId: TeamId, invitationId: InvitationId });
export const InvitationParams = z.object({ invitationId: InvitationId });
export const KeyParams = z.object({ teamId: TeamId, keyId: KeyId });
export const CallbackQuery = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
  error_description: z.string().optional(),
});

export * from "./schemas-analytics";
