/**
 * Database schema (PostgreSQL via Drizzle). This is the single source of truth.
 * Diagram: docs/reference/database-schema.md (regenerate with `pnpm run db:diagram`).
 * Times are epoch milliseconds. Secrets (*_enc) are AES-GCM encrypted (worker/lib/crypto.ts).
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  jsonb,
  timestamp,
  index,
  integer,
  primaryKey,
  pgTable,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** Rules of an endpoint as stored (same shape as `Transform` in worker/lib/transform.ts, which checks and applies them). */
type StoredTransform = {
  request: StoredRules;
  response: StoredRules;
};
type StoredRules = {
  headers: {
    action: "set" | "remove";
    name: string;
    value: string;
    source: "custom" | "id" | "time";
  }[];
  body: {
    action: "replace" | "append" | "create";
    path: string;
    value: string;
    source: "custom" | "id" | "time";
  }[];
};

/** People who signed in with Clerk. Our id (us_…) is used everywhere; clerk_user_id links the Clerk user (user_…). */
export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(), // us_…
    clerkUserId: text("clerk_user_id").unique(), // user_… (null until the first Clerk sign-in links the row)
    email: text("email").notNull(), // lower-case primary email
    banned: boolean("banned").notNull().default(false),
    locked: boolean("locked").notNull().default(false),
    clerkUpdatedAt: bigint("clerk_updated_at", { mode: "number" }),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    // Reject a still-valid JWT issued before a ban, even after an immediate unban.
    sessionsRevokedAt: bigint("sessions_revoked_at", { mode: "number" }),
    firstName: text("first_name").notNull().default(""),
    lastName: text("last_name").notNull().default(""),
    imageUrl: text("image_url"),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull(),
    lastSeenAt: bigint("last_seen_at", { mode: "number" }),
  },
  (t) => [
    uniqueIndex("users_active_email_idx")
      .on(t.email)
      .where(sql`${t.deletedAt} is null`),
  ],
);

/** A team owns integrations and gateway keys. Each user has at most one personal team. */
export const teams = pgTable(
  "teams",
  {
    id: text("id").primaryKey(), // tm_… (used in gateway URLs)
    name: text("name").notNull(),
    // Team gateway domain label: {slug}.apigate.dev (docs/team-domains.md). Random at creation, editable.
    slug: text("slug").notNull(),
    isPersonal: boolean("is_personal").notNull().default(false),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [
    uniqueIndex("teams_personal_idx")
      .on(t.createdBy)
      .where(sql`${t.isPersonal} = true`),
    uniqueIndex("teams_slug_idx").on(t.slug),
  ],
);

/** The default gateway mirrors its team's original hostname. */
export const gateways = pgTable(
  "gateways",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    slugChangedAt: bigint("slug_changed_at", { mode: "number" }),
    createdBy: text("created_by").references(() => users.id),
    name: text("name").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [uniqueIndex("gateways_name_idx").on(t.teamId, sql`lower(${t.name})`)],
);

/** Only the opaque public identifier and theme are used outside the console. */
export const teamBranding = pgTable("team_branding", {
  teamId: text("team_id")
    .primaryKey()
    .references(() => teams.id, { onDelete: "cascade" }),
  publicId: text("public_id").notNull().unique(),
  customColors: boolean("custom_colors").notNull().default(false),
  publicHeader: boolean("public_header").notNull().default(false),
  accentColor: text("accent_color").notNull().default("#2563eb"),
  headerBackground: text("header_background").notNull().default("#171717"),
  headerText: text("header_text").notNull().default("#ffffff"),
  logoFile: text("logo_file").unique(),
});

/** Custom domains of a team (Cloudflare for SaaS custom hostnames). docs/team-domains.md */
export const teamDomains = pgTable(
  "team_domains",
  {
    id: text("id").primaryKey(), // td_…
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    gatewayId: text("gateway_id").references(() => gateways.id),
    hostname: text("hostname").notNull().unique(), // lower case, e.g. api.acme.com
    cfHostnameId: text("cf_hostname_id"), // Cloudflare custom hostname id
    status: text("status", { enum: ["pending", "active", "failed"] })
      .notNull()
      .default("pending"),
    sslStatus: text("ssl_status"), // Cloudflare certificate status, e.g. pending_validation
    errors: jsonb("errors").$type<string[]>(), // Cloudflare verification errors
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    checkedAt: bigint("checked_at", { mode: "number" }),
  },
  (t) => [
    index("team_domains_team_idx").on(t.teamId),
    index("team_domains_status_idx").on(t.status, t.createdAt),
  ],
);

/** Team membership and role: owner > admin > member. */
export const teamMembers = pgTable(
  "team_members",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "admin", "member"] }).notNull(),
    joinedAt: bigint("joined_at", { mode: "number" }).notNull(),
    invitedBy: text("invited_by").references(() => users.id),
  },
  (t) => [
    primaryKey({ columns: [t.teamId, t.userId] }),
    index("team_members_user_idx").on(t.userId),
  ],
);

/** Invitation of an email address to a team. */
export const teamInvitations = pgTable(
  "team_invitations",
  {
    id: text("id").primaryKey(), // ti_…
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    email: text("email").notNull(), // lower-case
    role: text("role", { enum: ["admin", "member"] }).notNull(),
    invitedBy: text("invited_by")
      .notNull()
      .references(() => users.id),
    status: text("status", {
      enum: ["pending", "accepted", "declined", "revoked", "expired"],
    }).notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    respondedAt: bigint("responded_at", { mode: "number" }),
  },
  (t) => [
    index("team_invitations_email_idx").on(t.email, t.status),
    index("team_invitations_team_idx").on(t.teamId),
  ],
);

/**
 * A reusable OAuth2 connection of a team (one client ID and secret, one sign-in). Many endpoints can use one connection,
 * and reauthorizing it updates all of them (docs/endpoints-and-authentication.md). Connections that came from endpoints
 * created before the split keep the endpoint's id (in_…), so callback URLs registered at providers still work; new ones are cn_….
 */
export const connections = pgTable(
  "connections",
  {
    id: text("id").primaryKey(), // cn_… (in_… for connections migrated from an endpoint)
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // "oauth2", "api_key", "bearer" or "basic" (static credentials: secret in client_secret_enc, user name in client_id)
    name: text("name").notNull(),
    status: text("status", { enum: ["draft", "ready", "connected", "needs_reconnect"] }).notNull(),
    clientId: text("client_id"), // OAuth client ID
    clientSecretEnc: text("client_secret_enc"),
    // authorizeUrl, tokenUrl, apiBaseUrl (the allowed upstream URL: endpoints that use the connection must be on its host), scope, clientAuth, apiKeyHeader, testPath
    providerConfig: jsonb("provider_config").$type<Record<string, string>>(),
    accountUserId: text("account_user_id"),
    accountName: text("account_name"),
    accountEmail: text("account_email"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    connectedAt: bigint("connected_at", { mode: "number" }),
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
  },
  (t) => [index("connections_team_idx").on(t.teamId)],
);

/**
 * An endpoint: one gateway URL (in_…, used in router URLs) that forwards to an upstream URL, optionally signed in with a
 * connection. The credential columns (status, client_id, client_secret_enc, provider_config, account_*, connected_at) are
 * legacy from before connections existed: copied to `connections` by migration 0007 and no longer read or written.
 */
export const integrations = pgTable(
  "integrations",
  {
    id: text("id").primaryKey(), // in_… (used in gateway URLs)
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // "oauth2"
    name: text("name").notNull(),
    status: text("status", {
      enum: ["draft", "ready", "connected", "needs_reconnect", "disabled"],
    }).notNull(), // legacy: the state is computed from the connection
    clientId: text("client_id"), // legacy
    clientSecretEnc: text("client_secret_enc"), // legacy
    providerConfig: jsonb("provider_config").$type<Record<string, string>>(), // legacy
    accountUserId: text("account_user_id"), // legacy
    accountName: text("account_name"), // legacy
    accountEmail: text("account_email"), // legacy
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    connectedAt: bigint("connected_at", { mode: "number" }), // legacy
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
    // The destination: the request path after /api/router is appended to it. Null = not set yet (a draft).
    upstreamUrl: text("upstream_url"),
    // Null = the upstream is public: calls still need a gateway key, but nothing is sent upstream as authentication.
    connectionId: text("connection_id").references(() => connections.id, { onDelete: "set null" }),
    // Gateway route on the team's domain: https://{team host}{routePath}/… forwards like the router URL. "ANY" = every method.
    routeMethod: text("route_method").notNull().default("ANY"),
    routePath: text("route_path"),
    timeoutSeconds: integer("timeout_seconds").notNull().default(30), // wait for the upstream's response headers
    rateLimitPerMinute: integer("rate_limit_per_minute").notNull().default(0), // 0 = no limit
    allowedOrigins: jsonb("allowed_origins")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`), // browser origins that may call it
    logRequests: boolean("log_requests").notNull().default(true),
    // Header and JSON rules for the request to the origin and the response to the caller (worker/lib/transform.ts).
    transform: jsonb("transform")
      .$type<StoredTransform>()
      .notNull()
      .default(sql`'{"request":{"headers":[],"body":[]},"response":{"headers":[],"body":[]}}'`),
  },
  (t) => [
    index("integrations_team_idx").on(t.teamId),
    index("integrations_connection_idx").on(t.connectionId),
    index("integrations_route_lookup")
      .on(t.teamId, t.routePath)
      .where(sql`${t.routePath} is not null`),
  ],
);

/** Current OAuth tokens of a connection (at most one set). */
export const connectionTokens = pgTable(
  "connection_tokens",
  {
    connectionId: text("connection_id")
      .primaryKey()
      .references(() => connections.id, { onDelete: "cascade" }),
    accessTokenEnc: text("access_token_enc").notNull(),
    refreshTokenEnc: text("refresh_token_enc"),
    tokenType: text("token_type").notNull().default("Bearer"),
    accessExpiresAt: bigint("access_expires_at", { mode: "number" }).notNull(),
    refreshedAt: bigint("refreshed_at", { mode: "number" }).notNull(),
    refreshFailures: integer("refresh_failures").notNull().default(0),
    lastError: text("last_error"),
    keyVersion: integer("key_version").notNull(),
  },
  (t) => [index("connection_tokens_expiry_idx").on(t.accessExpiresAt)],
);

/** One-time OAuth `state` values for sign-ins in progress (30 minutes). `result` and `error` record how the sign-in ended. */
export const connectionStates = pgTable("connection_states", {
  id: text("id").primaryKey(),
  connectionId: text("connection_id")
    .notNull()
    .references(() => connections.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
  usedAt: bigint("used_at", { mode: "number" }),
  /** "connected" or "failed" once the callback finished; null while waiting. */
  result: text("result"),
  /** Why it failed, shown only to a signed-in admin of the team. */
  error: text("error"),
});

/**
 * Legacy: tokens of endpoints before connections existed. Frozen since migration 0007: connection_tokens takes the rows over
 * the first time a connection is used (worker/services/tokens.ts adoptLegacyTokens), so a refresh during the deploy is not lost.
 * A later migration drops this table.
 */
export const oauthTokens = pgTable(
  "oauth_tokens",
  {
    integrationId: text("integration_id")
      .primaryKey()
      .references(() => integrations.id, { onDelete: "cascade" }),
    accessTokenEnc: text("access_token_enc").notNull(),
    refreshTokenEnc: text("refresh_token_enc"),
    tokenType: text("token_type").notNull().default("Bearer"),
    accessExpiresAt: bigint("access_expires_at", { mode: "number" }).notNull(),
    refreshedAt: bigint("refreshed_at", { mode: "number" }).notNull(),
    refreshFailures: integer("refresh_failures").notNull().default(0),
    lastError: text("last_error"),
    keyVersion: integer("key_version").notNull(),
  },
  (t) => [index("oauth_tokens_expiry_idx").on(t.accessExpiresAt)],
);

/** Legacy: sign-ins in progress before connections existed (replaced by connection_states; a later migration drops it). */
export const oauthStates = pgTable("oauth_states", {
  id: text("id").primaryKey(),
  integrationId: text("integration_id")
    .notNull()
    .references(() => integrations.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
  usedAt: bigint("used_at", { mode: "number" }),
  result: text("result"),
  error: text("error"),
});

/** Keys that callers use to call the router. Only the SHA-256 hash is stored. */
export const gatewayKeys = pgTable(
  "gateway_keys",
  {
    id: text("id").primaryKey(), // gk_…
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    integrationId: text("integration_id").references(() => integrations.id, {
      onDelete: "cascade",
    }), // null = all
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    keyHash: text("key_hash").notNull(),
    keyEnc: text("key_enc"), // AES-GCM, so admins can copy the key again; null for keys created before
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    expiresAt: bigint("expires_at", { mode: "number" }),
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
    revokedAt: bigint("revoked_at", { mode: "number" }),
  },
  (t) => [
    uniqueIndex("gateway_keys_hash_idx").on(t.keyHash),
    index("gateway_keys_team_idx").on(t.teamId),
  ],
);

/** Path groups (pg_…): team rules that fold request paths into one route, such as /task/{id}/dessert (docs/path-groups.md). */
export const pathGroups = pgTable(
  "path_groups",
  {
    id: text("id").primaryKey(), // pg_…
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    method: text("method").notNull(), // ANY or an HTTP method
    kind: text("kind", { enum: ["pattern", "regex"] }).notNull(),
    pattern: text("pattern").notNull(),
    /** Traffic before this time (ms) keeps its old grouping; 0 = regrouped over the whole retained window. */
    appliesFrom: bigint("applies_from", { mode: "number" }).notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("path_groups_team_idx").on(t.teamId, t.createdAt)],
);

/** Personal API tokens (apt_…): a token acts as its owner, like a console session (docs/specs/2026-12-10-api-tokens-and-cli.md). Only the SHA-256 hash is stored. */
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: text("id").primaryKey(), // at_…
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    tokenHash: text("token_hash").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    expiresAt: bigint("expires_at", { mode: "number" }),
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
  },
  (t) => [
    uniqueIndex("api_tokens_hash_idx").on(t.tokenHash),
    index("api_tokens_user_idx").on(t.userId),
  ],
);

/** Who did what, per team. */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: text("id").primaryKey(), // ev_…
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => users.id), // null = not a person (cron, gateway call)
    // Who or what triggered it: a signed-in user, the hourly cron job, a gateway call, or the system.
    source: text("source", { enum: ["user", "cron", "gateway", "system"] })
      .notNull()
      .default("user"),
    action: text("action").notNull(),
    // Integration the event is about (kept as plain text so events survive a deleted integration).
    integrationId: text("integration_id"),
    targetId: text("target_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [
    index("audit_events_team_idx").on(t.teamId, t.createdAt),
    index("audit_events_integration_idx").on(t.teamId, t.integrationId, t.createdAt),
  ],
);

export type User = typeof users.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type TeamRole = (typeof teamMembers.$inferSelect)["role"];
export type TeamInvitation = typeof teamInvitations.$inferSelect;
export type Integration = typeof integrations.$inferSelect;
export type Connection = typeof connections.$inferSelect;
export type OAuthTokenRow = typeof connectionTokens.$inferSelect;
export type GatewayKey = typeof gatewayKeys.$inferSelect;
export type PathGroupRow = typeof pathGroups.$inferSelect;
export type ApiToken = typeof apiTokens.$inferSelect;
export type AuditEvent = typeof auditEvents.$inferSelect;
export type TeamDomain = typeof teamDomains.$inferSelect;

export const gatewayEndpoints = pgTable(
  "gateway_endpoints",
  {
    gatewayId: text("gateway_id")
      .notNull()
      .references(() => gateways.id, { onDelete: "cascade" }),
    endpointId: text("endpoint_id")
      .notNull()
      .references(() => integrations.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.gatewayId, t.endpointId] }),
    index("gateway_endpoints_reverse").on(t.endpointId),
  ],
);

export const gatewayAccess = pgTable(
  "gateway_access",
  {
    gatewayId: text("gateway_id")
      .notNull()
      .references(() => gateways.id, { onDelete: "cascade" }),
    keyId: text("key_id")
      .notNull()
      .references(() => gatewayKeys.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.gatewayId, t.keyId] }),
    index("gateway_access_reverse").on(t.keyId),
  ],
);

export type Family = { id: string; name: string; prefix: string };
export type Choice = { groupId: string | null; source: "Manual" | "Pattern" | "AI" | "Ungrouped" };
export type Decision = { groups: Family[]; choices: Record<string, Choice> };
export type Decisions = {
  enabled: boolean;
  endpoints: Record<string, Decision>;
  review: { at: number | null; status: string; assigned: number; reviewed: number };
};

// Versioned per-team decisions. Raw analytics and request bodies never enter this table.
export const discovery = pgTable("api_discovery", {
  teamId: text("team_id")
    .primaryKey()
    .references(() => teams.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  state: jsonb("state").notNull().$type<Decisions>(),
});

export const identityRules = pgTable(
  "identity_rules",
  {
    endpointId: text("endpoint_id")
      .primaryKey()
      .references(() => integrations.id, { onDelete: "cascade" }),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    config: jsonb("config").notNull().$type<import("../worker/identity-model.js").StoredRule>(),
    history: jsonb("history").notNull().$type<{ by: string; at: number; details: string }[]>(),
    reviewed: bigint("reviewed", { mode: "number" }).notNull().default(0),
    status: text("status").notNull().default("Pending"),
  },
  (t) => [index("identity_teams").on(t.teamId)],
);

export const identitySettings = pgTable("identity_settings", {
  teamId: text("team_id")
    .primaryKey()
    .references(() => teams.id, { onDelete: "cascade" }),
  days: integer("days").notNull().default(7),
  reviewed: bigint("reviewed", { mode: "number" }).notNull().default(0),
});

export const identityHints = pgTable(
  "identity_hints",
  {
    endpointId: text("endpoint_id")
      .notNull()
      .references(() => identityRules.endpointId, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    path: text("path").notNull(),
    count: integer("count").notNull(),
    seen: bigint("seen", { mode: "number" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.endpointId, t.revision, t.path] }),
    index("identity_hint_expiry").on(t.seen),
  ],
);

export const userRequests = pgTable(
  "user_requests",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    profileId: text("profile_id").notNull(),
    requestId: text("request_id").primaryKey(),
    endpointId: text("endpoint_id")
      .notNull()
      .references(() => integrations.id, { onDelete: "cascade" }),
    gatewayId: text("gateway_id").notNull(),
    at: bigint("at", { mode: "number" }).notNull(),
    route: text("route").notNull(),
    status: integer("status").notNull(),
    ms: integer("ms").notNull(),
  },
  (t) => [
    index("profile_activity").on(t.teamId, t.profileId, t.at),
    index("activity_expiry").on(t.at),
  ],
);

export const profileFields = pgTable(
  "profile_fields",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    profileId: text("profile_id").notNull(),
    endpointId: text("endpoint_id")
      .notNull()
      .references(() => integrations.id, { onDelete: "cascade" }),
    field: text("field").notNull(),
    source: text("source").notNull(),
    valueEnc: text("value_enc").notNull(),
    at: bigint("at", { mode: "number" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.teamId, t.profileId, t.endpointId, t.field] }),
    index("profile_expiry").on(t.at),
  ],
);

/** Atomic replay protection for gateway activity, retained past the queue retry window. */
export const gatewayReceipts = pgTable(
  "gateway_receipts",
  {
    id: text("id").primaryKey(),
    received: bigint("received", { mode: "number" }).notNull(),
  },
  (t) => [index("gateway_receipts_expiry").on(t.received)],
);
