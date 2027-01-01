import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { teamBranding } from "../../../db/schema";
import type { Brand } from "./palette";

/** Read the brand settings for a single team. */
export async function getBrand(db: Db, teamId: string): Promise<Brand | undefined> {
  return db.query.teamBranding.findFirst({ where: eq(teamBranding.teamId, teamId) });
}
