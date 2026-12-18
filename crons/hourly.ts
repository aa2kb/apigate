import {identityMaintenance} from "../worker/services/identity-review";
/** Hourly: refresh tokens that expire in the current or next hour; re-check pending custom domains. */
import { dailyReview } from "../worker/services/discovery-review";
import { defineScheduled } from "void";
import { refreshExpiringTokens } from "../worker/gateway/cron";
import { checkPendingDomains } from "../worker/gateway/domain-cron";
import type { Bindings } from "../worker/types";

export const cron = "0 * * * *";

export default defineScheduled(async (_controller, env) => {
  await Promise.all([identityMaintenance(env as unknown as Bindings),dailyReview(env as unknown as Bindings), refreshExpiringTokens(env as unknown as Bindings), checkPendingDomains(env as unknown as Bindings)]);
});
