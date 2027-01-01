import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { discovery } from "../../../db/schema";
import type { Decisions } from "../../../db/schema";
import { initialDecisions } from "./initial-decisions";

/** A team's decisions at one revision. Revision 0 was never saved. */
export type Snapshot = { teamId: string; revision: number; state: Decisions };

/** Reads the decisions of a team. */
export async function loadDecisions(db: Db, teamId: string): Promise<Snapshot> {
  const row = await db.query.discovery.findFirst({ where: eq(discovery.teamId, teamId) });
  return { teamId, revision: row?.revision ?? 0, state: row?.state ?? initialDecisions() };
}
