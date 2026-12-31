import { drizzle } from "drizzle-orm/d1";
import { markReadDatabase, ReadOnlyViolation, requireRead } from "./read";
import * as schema from "./schema";

type Source = { DB: D1Database; APIGATE_READ_ONLY?: string };

export function database(env: Source): D1Database {
  if (env.APIGATE_READ_ONLY !== "true") return env.DB;
  // A batch can only contain statements prepared by this guarded handle.
  const prepared = new WeakMap<D1PreparedStatement, D1PreparedStatement>();
  function wrap(stmt: D1PreparedStatement): D1PreparedStatement {
    const safe = {
      bind: (...values: unknown[]) => wrap(stmt.bind(...values)),
      first: stmt.first.bind(stmt), all: stmt.all.bind(stmt),
      raw: stmt.raw.bind(stmt), run: stmt.run.bind(stmt),
    } as D1PreparedStatement;
    prepared.set(safe, stmt);
    return safe;
  }
  return {
    prepare(text: string) {
      requireRead(text);
      return wrap(env.DB.prepare(text));
    },
    batch(list: D1PreparedStatement[]) {
      return env.DB.batch(list.map(item => {
        const stmt = prepared.get(item);
        if (!stmt) throw new ReadOnlyViolation();
        return stmt;
      }));
    },
    exec() { throw new ReadOnlyViolation(); },
    withSession() { throw new ReadOnlyViolation(); },
    dump() { throw new ReadOnlyViolation(); },
  } as D1Database;
}

export function createDb(env: Source) {
  const db = drizzle(database(env), { schema });
  return env.APIGATE_READ_ONLY === "true" ? markReadDatabase(db) : db;
}

export type Db = ReturnType<typeof createDb>;
