import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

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
