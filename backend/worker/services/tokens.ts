import { sql } from "drizzle-orm";

import type { Db } from "../../db/client";
import { isReadDatabase } from "../../db/read";

/**
 * Takes over tokens saved in the legacy oauth_tokens table (written by the previous version while migration 0007 and the deploy overlapped,
 * or newer than the copy the migration made). Only a token that is newer than the one in connection_tokens replaces it.
 * One connection, or every connection when `connectionId` is left out.
 */
export async function adoptLegacyTokens(db: Db, connectionId?: string): Promise<void> {
  if (isReadDatabase(db)) return;
  const only = connectionId ? sql`AND o.integration_id = ${connectionId}` : sql``;
  const result = await db.execute(sql`
    INSERT INTO connection_tokens (connection_id, access_token_enc, refresh_token_enc, token_type, access_expires_at, refreshed_at, refresh_failures, last_error, key_version)
    SELECT o.integration_id, o.access_token_enc, o.refresh_token_enc, o.token_type, o.access_expires_at, o.refreshed_at, o.refresh_failures, o.last_error, o.key_version
    FROM oauth_tokens o WHERE o.integration_id IN (SELECT id FROM connections) ${only}
    ON CONFLICT(connection_id) DO UPDATE SET access_token_enc = excluded.access_token_enc, refresh_token_enc = excluded.refresh_token_enc, token_type = excluded.token_type,
      access_expires_at = excluded.access_expires_at, refreshed_at = excluded.refreshed_at, refresh_failures = excluded.refresh_failures, last_error = excluded.last_error, key_version = excluded.key_version
    WHERE excluded.refreshed_at > connection_tokens.refreshed_at`);
  if ((result.rowCount ?? 0) > 0) {
    await db.execute(
      sql`UPDATE connections SET status = 'connected' WHERE status = 'ready' AND id IN (SELECT connection_id FROM connection_tokens)`,
    );
  }
}
