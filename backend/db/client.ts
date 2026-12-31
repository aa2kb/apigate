import { Socket } from "node:net";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

/** Hyperdrive pools origin connections. Never reuse a socket across Worker requests. */
export function createDb(binding: Pick<Hyperdrive, "connectionString">): Db {
  const pool = new Pool({
    connectionString: binding.connectionString,
    stream: () => new Socket(),
    max: 3,
    maxUses: 1,
    connectionTimeoutMillis: 5000,
  });
  return drizzle(pool, { schema });
}

/** Build on the transaction client and execute in order. A failed statement
 * aborts the entire unit before the next statement can run. */
export async function transaction<const T extends readonly PromiseLike<unknown>[]>(
  db: Db, build: (tx: Db) => T, snapshot = false,
): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  return db.transaction(async tx => {
    const result = [];
    for (const query of build(tx)) result.push(await query);
    return result as { -readonly [K in keyof T]: Awaited<T[K]> };
  }, snapshot ? { isolationLevel: "repeatable read", accessMode: "read only" } : undefined);
}
