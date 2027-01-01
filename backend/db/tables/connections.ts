import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgTable, text } from "drizzle-orm/pg-core";

import { users, teams } from "./accounts.ts";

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
