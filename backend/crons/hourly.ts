import { lt } from "drizzle-orm";
import { defineScheduled } from "void";

import { createDb } from "../db/client";
import { gatewayReceipts } from "../db/schema";
import { refreshDirectory } from "../worker/directory/publisher";
import { refreshExpiringTokens } from "../worker/gateway/cron";
import { checkPendingDomains } from "../worker/gateway/domain-cron";
import { readOnly } from "../worker/read-only";
import { clerkCatchUp } from "../worker/services/clerk-catch-up";
/** Hourly: refresh tokens that expire in the current or next hour; re-check pending custom domains. */
import { dailyReview } from "../worker/services/discovery-review";
import { identityMaintenance } from "../worker/services/identity-review";
import type { Bindings } from "../worker/types";

export const cron = "0 * * * *";

export default defineScheduled(async (_controller, env) => {
  const bindings = env as unknown as Bindings;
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
      .where(lt(gatewayReceipts.received, Date.now() - 31 * 86_400_000));
  }
});
