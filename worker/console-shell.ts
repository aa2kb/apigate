/// <reference types="vite/client" />
/**
 * The console (the app and sign-in) is a client-rendered single page app. Unknown paths answer 404 (void.config.ts:
 * routing.notFound "404-page", so a real 404 page and status for crawlers), so the Worker serves the console's own
 * paths the app shell instead: the same page as index.html without a prerendered landing page, marked noindex
 * (scripts/prerender). docs/seo.md.
 */
const APP_PATH = "/app", CONNECT_DONE_PATH = "/connect/done", SIGN_IN_PATH = "/sign-in";

/** The prerendered file the console is served from (a `.html` file, so no trailing-slash redirect). */
export const APP_SHELL_PATH = "/app-shell";

const CONSOLE_PATHS = [APP_PATH, SIGN_IN_PATH, CONNECT_DONE_PATH];

/** True for a console path: /app, /sign-in, /connect/done and anything below them. */
export function isConsolePath(pathname: string): boolean {
  return CONSOLE_PATHS.some((base) => pathname === base || pathname.startsWith(`${base}/`));
}

/** A page address (not a file, not Vite's or Void's own): the paths `vite dev` answers with index.html. */
function isPagePath(pathname: string): boolean {
  return !pathname.startsWith("/@") && !pathname.startsWith("/__") && !pathname.slice(pathname.lastIndexOf("/")).includes(".");
}

/**
 * The app shell for a console page request, or null when the path is not the console's (or the shell is not built).
 * `vite dev` has no prerendered files and does not build the shell: there every page address gets index.html (the single page app).
 */
export async function consoleShell(request: Request, env: { ASSETS?: Pick<Fetcher, "fetch"> }): Promise<Response | null> {
  if ((request.method !== "GET" && request.method !== "HEAD") || !env.ASSETS) return null;
  const url = new URL(request.url);
  const dev = import.meta.env?.DEV && isPagePath(url.pathname) && (request.headers.get("accept") ?? "").includes("text/html");
  if (!dev && !isConsolePath(url.pathname)) return null;
  if (dev) {
    const index = await env.ASSETS.fetch(new Request(new URL("/index.html", url), { method: request.method }));
    return index.status === 200 ? new Response(index.body, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }) : null;
  }
  const asset = await env.ASSETS.fetch(new Request(new URL(APP_SHELL_PATH, url), { method: request.method, headers: { accept: "text/html" } }));
  if (asset.status !== 200) return null;
  const headers = new Headers(asset.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("X-Robots-Tag", "noindex");
  return new Response(asset.body, { status: 200, headers });
}
