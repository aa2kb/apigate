import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { identitySettings } from "../../../db/schema";

const DEFAULT_DAYS = 7;

/** How many days a team keeps the requests and fields of its users. */
export async function readRetentionDays(db: Db, teamId: string): Promise<number> {
  const settings = await db.query.identitySettings.findFirst({
    where: eq(identitySettings.teamId, teamId),
  });
  return settings?.days ?? DEFAULT_DAYS;
}
