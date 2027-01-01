import { and, eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { discovery } from "../../../db/schema";
import { conflict } from "../../lib/errors";
import type { Snapshot } from "./load-decisions";

const MAX_BYTES = 1_500_000;

/** Claims a review or commits an edit, only if nobody else has changed the team's decisions. */
export async function saveDecisions(db: Db, snapshot: Snapshot): Promise<void> {
  const { teamId, state, revision } = snapshot;
  if (new TextEncoder().encode(JSON.stringify(state)).length > MAX_BYTES) {
    throw conflict("Discovery storage limit reached");
  }
  const next = { state, revision: revision + 1 };
  const write = revision
    ? db
        .update(discovery)
        .set(next)
        .where(and(eq(discovery.teamId, teamId), eq(discovery.revision, revision)))
    : db
        .insert(discovery)
        .values({ teamId, ...next })
        .onConflictDoNothing();
  const { rowCount } = await write;
  if (rowCount === null || rowCount === 0) {
    throw conflict("Discovery changed. Refresh and try again.");
  }
  snapshot.revision = next.revision;
}
