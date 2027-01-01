import { Socket } from "node:net";

import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PoolClient, QueryConfig } from "pg";

import { markReadDatabase, ReadOnlyViolation, requireRead } from "./read";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

// Use a database-enforced read-only transaction for every checkout. A
// connection option alone is unsafe with transaction pooling. Drizzle uses
// pool.query for ordinary reads and pool.connect for explicit transactions.
function readPool(pool: Pool): Pool {
  async function checkout() {
    const client = await pool.connect();
    let active = false;
    const query = async (statement: string | QueryConfig, params?: unknown[]) => {
      const text = typeof statement === "string" ? statement : statement.text;
      if (
        !active &&
        /^begin( isolation level (read committed|repeatable read|serializable))?( read only)?$/i.test(
          text,
        )
      ) {
        const result = await client.query(`${text.replace(/ read only$/i, "")} READ ONLY`);
        active = true;
        return result;
      }
      if (!active) throw new ReadOnlyViolation();
      if (/^(commit|rollback)$/i.test(text)) active = false;
      else requireRead(text);
      return client.query(statement, params);
    };
    return { query, release: () => client.release(true) } as unknown as PoolClient;
  }
  return new Proxy(pool, {
    get(_target, key) {
      if (key === "connect") return checkout;
      if (key === "query") {
        return async (statement: string | QueryConfig, params?: unknown[]) => {
          requireRead(typeof statement === "string" ? statement : statement.text);
          const client = await checkout();
          try {
            await client.query("begin");
            const result = await client.query(statement, params);
            await client.query("rollback");
            return result;
          } finally {
            client.release();
          }
        };
      }
      if (key === "then") return undefined;
      throw new ReadOnlyViolation();
    },
  });
}

/** Hyperdrive pools origin connections. Never reuse a socket across Worker requests. */
export function createDb(env: {
  HYPERDRIVE: Pick<Hyperdrive, "connectionString">;
  APIGATE_READ_ONLY?: string;
}): Db {
  const pool = new Pool({
    connectionString: env.HYPERDRIVE.connectionString,
    stream: () => new Socket(),
    max: 3,
    maxUses: 1,
    connectionTimeoutMillis: 5000,
  });
  if (env.APIGATE_READ_ONLY === "true") {
    return markReadDatabase(drizzle({ client: readPool(pool), schema }));
  }
  return drizzle(pool, { schema });
}

/** Build on the transaction client and execute in order. A failed statement
 * aborts the entire unit before the next statement can run. */
export async function transaction<const T extends readonly PromiseLike<unknown>[]>(
  db: Db,
  build: (tx: Db) => T,
  snapshot = false,
): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  return db.transaction(
    async (tx) => {
      const result = [];
      for (const query of build(tx)) result.push(await query);
      return result as { -readonly [K in keyof T]: Awaited<T[K]> };
    },
    snapshot ? { isolationLevel: "repeatable read", accessMode: "read only" } : undefined,
  );
}
