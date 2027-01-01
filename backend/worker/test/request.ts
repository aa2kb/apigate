import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";

export const TEST_ORIGIN = "http://127.0.0.1:5188";

/** Marks a request the bridge handed back to Void (static files and the SPA), which these tests don't run. */
export const FELL_THROUGH = 599;

type RequestOptions = RequestInit & { as?: string; json?: unknown; host?: string };
function testRequest(path: string, init: RequestOptions = {}): Request {
  const headers = new Headers(init.headers);
  if (init.as) headers.set("authorization", init.as);
  if (!headers.has("origin")) headers.set("origin", TEST_ORIGIN);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.json);
  }
  const origin = init.host ? `http://${init.host}:5188` : TEST_ORIGIN;
  return new Request(`${origin}${path}`, { ...init, headers, body: body ?? null });
}

/**
 * Sends a request through the Void bridge (the path production takes, middleware/01.existing-app.ts) with the test bindings and waits for background work. `as` = Authorization header (worker/test/sign-in.ts).
 * `host` sends it to another host on the same port, e.g. a team domain "k3j9x2ab.localhost".
 */
export async function request(path: string, init?: RequestOptions): Promise<Response> {
  const { forwardToExistingApp } = await import("../bridge");
  const ctx = createExecutionContext();

  const res = await forwardToExistingApp(testRequest(path, init), env, ctx);
  await waitOnExecutionContext(ctx);
  // Events of one millisecond sort by random id (worker/services/activity.ts), so give each request its own.
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 2);
  });
  return res ?? new Response(null, { status: FELL_THROUGH });
}
