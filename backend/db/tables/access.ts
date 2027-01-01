import { bigint, index, jsonb, pgTable, primaryKey, text, uniqueIndex } from "drizzle-orm/pg-core";

import { users, teams, gateways } from "./accounts.ts";
import { integrations } from "./connections.ts";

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
