/**
 * Bridge from Void to the existing Hono app (worker/app.ts) during the Void migration (docs/void.md).
 * voidPlugin() ignores a custom Worker entry, so every request first goes to the existing app: it owns /api/*,
 * /docs, /llms.txt, the gateway router and callback, and team / custom domain hosts. Paths it doesn't own
 * come back as a marked 404 and Void serves them: the console's pages get the app shell (worker/console-shell.ts),
 * the rest come from the built files (the prerendered public pages) and unknown paths get the real 404 page.
 */
import { defineMiddleware } from "void";

import { forwardToExistingApp } from "../worker/bridge";
import { consoleShell } from "../worker/console-shell";

export default defineMiddleware(async (c, next) => {
  const response = await forwardToExistingApp(c.req.raw, c.env, c.executionCtx);
  if (response) return response;
  const shell = await consoleShell(c.req.raw, c.env);
  if (shell) return shell;
  await next();
  return undefined;
});
