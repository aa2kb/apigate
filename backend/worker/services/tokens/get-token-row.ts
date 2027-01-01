import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connectionTokens } from "../../../db/schema";
import type { OAuthTokenRow } from "../../../db/schema";
import { adoptLegacyTokens } from "../tokens";

/** The saved (encrypted) tokens of a connection. */
export async function getTokenRow(
  db: Db,
  connectionId: string,
): Promise<OAuthTokenRow | undefined> {
  await adoptLegacyTokens(db, connectionId);
  return db.query.connectionTokens.findFirst({
    where: eq(connectionTokens.connectionId, connectionId),
  });
}
