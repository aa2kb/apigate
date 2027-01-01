import { createDb } from "../../db/client";
import { HOUR, now } from "../lib/time";
import { findExpiringConnectionIds } from "../services/tokens/find-expiring-connection-ids";
import { writeLog } from "../write-log";
import { tokenStub } from "./token-stub";

/** The hourly job looks ahead to the end of the next hour. */
export const REFRESH_WINDOW = 2 * HOUR;
const CONCURRENCY = 5;

type RefreshBindings = Parameters<typeof createDb>[0] & Parameters<typeof tokenStub>[0];

export type CronSummary = { checked: number; refreshed: number; failed: number };

/**
 * Hourly (minute 0): refresh every connected connection whose token expires
 * in the current or the next hour. Each refresh runs in that connection's Durable Object.
 */
export async function refreshExpiringTokens(env: RefreshBindings): Promise<CronSummary> {
  const ids = await findExpiringConnectionIds(createDb(env), now() + REFRESH_WINDOW);
  const summary: CronSummary = { checked: ids.length, refreshed: 0, failed: 0 };
  for (let i = 0; i < ids.length; i += CONCURRENCY) {
    const batch = ids.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map(async (id) =>
        tokenStub(env, id).getAccessToken(id, { source: "cron" }, REFRESH_WINDOW),
      ),
    );
    for (const result of results) {
      if (result.status === "rejected" || !result.value.ok) {
        summary.failed++;
      } else if (result.value.refreshed) {
        summary.refreshed++;
      }
    }
  }
  writeLog({ level: "log", result: { event: "token_refresh_cron", ...summary } });
  return summary;
}
