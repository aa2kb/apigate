import { Socket } from "node:net";

import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import type { QueryConfig, PoolClient, QueryResult } from "pg";

import { markReadDatabase, ReadOnlyViolation, requireRead } from "./read";
import * as schema from "./schema";

/** The database, or an open transaction on it. */
export type Db = PgDatabase<NodePgQueryResultHKT, typeof schema>;

// Use a database-enforced read-only transaction for every checkout. A
// connection option alone is unsafe with transaction pooling. Drizzle uses
// pool.query for ordinary reads and pool.connect for explicit transactions.
async function checkout(pool: Pool): Promise<PoolClient> {
  const client = await pool.connect();
  let active = false;
  const query = async (
    statement: string | QueryConfig,
    params?: unknown[],
  ): Promise<QueryResult> => {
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
  // Everything else stays hidden, so a caller cannot get around the checks above.
  return new Proxy(client, {
    get(_target, key) {
      if (key === "query") return query;
      return key === "release" ? () => client.release(true) : undefined;
    },
  });
}

function readPool(pool: Pool): Pool {
  return new Proxy(pool, {
    get(_target, key) {
      if (key === "connect") return async () => checkout(pool);
      if (key === "query") {
        return async (
          statement: string | QueryConfig,
          params?: unknown[],
        ): Promise<QueryResult> => {
          requireRead(typeof statement === "string" ? statement : statement.text);
          const client = await checkout(pool);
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
      if (key === "then") return;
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

export { transaction } from "./transaction";
