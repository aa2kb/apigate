/**
 * Database schema (PostgreSQL via Drizzle). This is the single source of truth.
 * Diagram: docs/reference/database-schema.md (regenerate with `pnpm run db:diagram`).
 * Times are epoch milliseconds. Secrets (*_enc) are AES-GCM encrypted (worker/lib/crypto.ts).
 */
import { pgTable, text, bigint, index } from "drizzle-orm/pg-core";

import type { gatewayKeys, pathGroups, apiTokens, auditEvents } from "./tables/access.ts";
import type { users, teams, teamDomains, teamMembers, teamInvitations } from "./tables/accounts.ts";
import type { connections, integrations, connectionTokens } from "./tables/connections.ts";

export {
  users,
  teams,
  gateways,
  teamBranding,
  teamDomains,
  teamMembers,
  teamInvitations,
} from "./tables/accounts.ts";
export {
  connections,
  integrations,
  connectionTokens,
  connectionStates,
  oauthTokens,
  oauthStates,
} from "./tables/connections.ts";
export {
  gatewayKeys,
  pathGroups,
  apiTokens,
  auditEvents,
  gatewayEndpoints,
  gatewayAccess,
} from "./tables/access.ts";
export {
  discovery,
  identityRules,
  identitySettings,
  identityHints,
  userRequests,
  profileFields,
  type Family,
  type Choice,
  type Decision,
  type Decisions,
} from "./tables/analytics.ts";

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

/** Atomic replay protection for gateway activity, retained past the queue retry window. */
export const gatewayReceipts = pgTable(
  "gateway_receipts",
  {
    id: text("id").primaryKey(),
    received: bigint("received", { mode: "number" }).notNull(),
  },
  (t) => [index("gateway_receipts_expiry").on(t.received)],
);
