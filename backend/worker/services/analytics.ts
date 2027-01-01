import { z } from "zod";

export type AnalyticsEnv = { CF_ACCOUNT_ID?: string; CF_ANALYTICS_TOKEN?: string };

const SqlReply = z.object({ data: z.array(z.unknown()).nullish() });

/** Runs SQL on the Analytics Engine SQL API. Without credentials (local dev) it returns no rows and `available: false`. */
export async function runSql(
  env: AnalyticsEnv,
  sql: string,
  fetcher: typeof fetch = fetch,
): Promise<{ available: boolean; rows: unknown[] }> {
  if (!env.CF_ACCOUNT_ID || !env.CF_ANALYTICS_TOKEN) return { available: false, rows: [] };
  const reply = await fetcher(
    `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, "Content-Type": "text/plain" },
      body: sql,
    },
  );
  if (!reply.ok) throw new Error(`Analytics query failed with ${reply.status}`);
  const { data } = SqlReply.parse(await reply.json());
  return { available: true, rows: data ?? [] };
}
