import type { Db } from "./client";

type Results<T extends readonly PromiseLike<unknown>[]> = {
  -readonly [K in keyof T]: Awaited<T[K]>;
};

/** Results are collected in query order, so a full list has the type of each query at its own position. */
function isComplete<T extends readonly PromiseLike<unknown>[]>(
  results: unknown[],
  queries: T,
): results is Results<T> {
  return results.length === queries.length;
}

/** Build on the transaction client and execute in order. A failed statement
 * aborts the entire unit before the next statement can run. */
export async function transaction<const T extends readonly PromiseLike<unknown>[]>(
  db: Db,
  build: (tx: Db) => T,
  mode: "default" | "snapshot" = "default",
): Promise<Results<T>> {
  return db.transaction(
    async (tx) => {
      const queries = build(tx);
      const results: unknown[] = [];
      for (const query of queries) results.push(await query);
      if (!isComplete(results, queries)) throw new Error("Incomplete transaction");
      return results;
    },
    mode === "snapshot"
      ? { isolationLevel: "repeatable read", accessMode: "read only" }
      : undefined,
  );
}
