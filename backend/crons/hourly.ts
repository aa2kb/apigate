import { lt } from "drizzle-orm";
import { defineScheduled } from "void";

import { createDb } from "../db/client";
import { gatewayReceipts } from "../db/schema";
import { bindingsFrom } from "../worker/bindings";
import { refreshDirectory } from "../worker/directory/refresh-directory";
import { refreshExpiringTokens } from "../worker/gateway/cron";
import { checkPendingDomains } from "../worker/gateway/domain-cron";
import { DAY } from "../worker/lib/time";
import { readOnly } from "../worker/read-only";
import { clerkCatchUp } from "../worker/services/clerk-catch-up";
import { dailyReview } from "../worker/services/discovery-review";
import { identityMaintenance } from "../worker/services/identity-review";

export const cron = "0 * * * *";

/** How long the receipt of a gateway event is kept, so a late retry is not counted twice. */
const retentionDays = 31;
const RECEIPT_RETENTION = retentionDays * DAY;

/** Hourly: refresh tokens that expire in the current or next hour; re-check pending custom domains. */
export default defineScheduled(async (_controller, env) => {
  const bindings = bindingsFrom(env);
  if (readOnly(bindings)) return;
  try {
    await Promise.all([
      clerkCatchUp(bindings, _controller.scheduledTime),
      identityMaintenance(bindings),
      dailyReview(bindings),
      refreshExpiringTokens(bindings),
      checkPendingDomains(bindings),
    ]);
  } finally {
    await refreshDirectory(bindings);
    await createDb(bindings)
      .delete(gatewayReceipts)
      .where(lt(gatewayReceipts.received, Date.now() - RECEIPT_RETENTION));
  }
});
