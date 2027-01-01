import { env } from "cloudflare:workers";
import { getTableName, isTable } from "drizzle-orm";
import { expect } from "vitest";

import { createDb } from "../../db/client";
import * as schema from "../../db/schema";

/** Read all columns, including activity and token timestamps. Row order is not significant. */
export async function databaseSnapshot(): Promise<Record<string, string[]>> {
  const db = createDb(env);
  const tables = Object.values(schema).filter((entry) => isTable(entry));
  expect(tables).toHaveLength(26);
  const rows: Record<string, string[]> = {};
  for (const table of tables) {
    const found = await db.select().from(table);
    rows[getTableName(table)] = found.map((row) => JSON.stringify(row)).toSorted();
  }
  return rows;
}
