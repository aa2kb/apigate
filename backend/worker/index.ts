import { clerkCatchUp } from "./services/clerk-catch-up";
import { readOnly } from "./read-only";
import { createApp } from "./app";
import { refreshExpiringTokens } from "./gateway/cron";
import { checkPendingDomains } from "./gateway/domain-cron";
import type { Bindings } from "./types";

export { IntegrationToken } from "./gateway/integration-token";

const app = createApp();

export default {
  fetch: app.fetch,
  /** Hourly cron: refresh tokens that expire in the current or next hour; re-check pending custom domains. */
  scheduled(_controller, env, ctx) {
    if (readOnly(env)) return;
    ctx.waitUntil(clerkCatchUp(env, _controller.scheduledTime));
    ctx.waitUntil(refreshExpiringTokens(env));
    ctx.waitUntil(checkPendingDomains(env));
  },
} satisfies ExportedHandler<Bindings>;
