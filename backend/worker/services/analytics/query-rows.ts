import { z } from "zod";

import { runSql } from "../analytics";
import type { AnalyticsEnv } from "../analytics";

export type QueryResult<Row> = { available: boolean; rows: Row[] };

/** Runs a query and checks each row it returns. */
export async function queryRows<Schema extends z.ZodType>(
  env: AnalyticsEnv,
  sql: string,
  { row, fetcher = fetch }: { row: Schema; fetcher?: typeof fetch | undefined },
): Promise<QueryResult<z.output<Schema>>> {
  const { available, rows } = await runSql(env, sql, fetcher);
  return { available, rows: z.array(row).parse(rows) };
}
