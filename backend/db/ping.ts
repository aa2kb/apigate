import { sql } from "drizzle-orm";

import type { Db } from "./client";

/** Returns true when the database answers a trivial query. */
export async function pingDb(db: Db): Promise<boolean> {
  try {
    const {
      rows: [row],
    } = await db.execute<{ ok: number }>(sql`select 1 as ok`);
    return row?.ok === 1;
  } catch {
    return false;
  }
}
