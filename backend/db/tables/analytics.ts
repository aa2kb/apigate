import { bigint, index, integer, jsonb, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

import type { StoredRule } from "../../worker/identity-model.js";
import { teams } from "./accounts.ts";
import { integrations } from "./connections.ts";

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
    config: jsonb("config").notNull().$type<StoredRule>(),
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
