/// <reference types="vite/client" />
/**
 * The console (the app and sign-in) is a client-rendered single page app at the root of its own host
 * (APP_URL, https://app.apigate.dev/). Unknown paths answer 404 (void.config.ts: routing.notFound "404-page", so a real
 * 404 page and status for crawlers), so the Worker serves the console's own paths the app shell instead: the same page
 * as index.html without a prerendered landing page, marked noindex (scripts/prerender). docs/seo.md, docs/domains.md.
 *
 * There is no /app route: /app and everything below it get the real 404 on every host (no redirects).
 * On the app host the console owns the root; the public pages (landing, blog, product pages) answer 404 there,
 * so the app host never shows the marketing site. On the public host the console has no pages at all.
 * Without a separate app host (APP_URL empty, self-hosting and local dev) both share one host and the root stays the landing page.
 */
import { hostOf } from "./lib/hostnames";

const CONNECT_DONE_PATH = "/connect/done";
const SIGN_IN_PATH = "/sign-in";

/** The prerendered file the console is served from (a `.html` file, so no trailing-slash redirect). */
export const APP_SHELL_PATH = "/app-shell";

/** The prerendered 404 page. */
const NOT_FOUND_PATH = "/404";

/** The console's page trees: the app's own routes (welcome, teams) plus sign-in and the end of Connect. */
const CONSOLE_PATHS = ["/welcome", "/teams", SIGN_IN_PATH, CONNECT_DONE_PATH];

/** Which host a request reached: the separate app host, the public host beside it, or one host serving both. */
export type Surface = "app" | "public" | "single";

type HostEnv = { PUBLIC_URL?: string; APP_URL?: string };

/** The surface of a host. Without APP_URL (or with APP_URL on the public host) there is a single host. */
export function surfaceOf(host: string, env: HostEnv): Surface {
  if (!env.APP_URL || !env.PUBLIC_URL) return "single";
  const app = hostOf(env.APP_URL);
  if (app === hostOf(env.PUBLIC_URL)) return "single";
  return host.toLowerCase() === app ? "app" : "public";
}

/** True for a console page on that surface: the app root (app host only), /welcome, /teams, /sign-in, /connect/done and below them. */
export function isConsolePath(pathname: string, surface: Surface = "single"): boolean {
  if (surface === "public") return false;
  if (surface === "app" && pathname === "/") return true;
  return CONSOLE_PATHS.some((base) => pathname === base || pathname.startsWith(`${base}/`));
}

/** A page address (not a file, not Vite's or Void's own): the paths `vite dev` answers with index.html. */
function isPagePath(pathname: string): boolean {
  return (
    !pathname.startsWith("/@") &&
    !pathname.startsWith("/__") &&
    !pathname.slice(pathname.lastIndexOf("/")).includes(".")
  );
}

function html(body: BodyInit | null, status: number, from: Headers, robots: string): Response {
  const headers = new Headers(from);
  headers.set("Cache-Control", "no-store");
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("X-Robots-Tag", robots);
  return new Response(body, { status, headers });
}

/**
 * The app shell for a console page request, the 404 page for any other page address on the app host, or null when
 * the request is not the console's (or the shell is not built).
 * `vite dev` has no prerendered files and does not build the shell: there every page address gets index.html (the
 * single page app, which picks the landing page or the app by host: console app/surface.ts).
 */
export async function consoleShell(
  request: Request,
  env: HostEnv & { ASSETS?: Pick<Fetcher, "fetch"> },
): Promise<Response | null> {
  if ((request.method !== "GET" && request.method !== "HEAD") || !env.ASSETS) return null;
  const url = new URL(request.url);
  const dev =
    import.meta.env?.DEV &&
    isPagePath(url.pathname) &&
    (request.headers.get("accept") ?? "").includes("text/html");
  if (dev) {
    const index = await env.ASSETS.fetch(
      new Request(new URL("/index.html", url), { method: request.method }),
    );
    return index.status === 200
      ? new Response(index.body, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        })
      : null;
  }
  const surface = surfaceOf(url.hostname, env);
  if (!isConsolePath(url.pathname, surface)) {
    if (surface !== "app" || !isPagePath(url.pathname)) return null;
    // The app host shows no public pages: any other page address is the real 404.
    const missing = await env.ASSETS.fetch(
      new Request(new URL(NOT_FOUND_PATH, url), {
        method: request.method,
        headers: { accept: "text/html" },
      }),
    );
    return html(
      missing.status === 200 ? missing.body : "Not found",
      404,
      missing.headers,
      "noindex",
    );
  }
  const asset = await env.ASSETS.fetch(
    new Request(new URL(APP_SHELL_PATH, url), {
      method: request.method,
      headers: { accept: "text/html" },
    }),
  );
  if (asset.status !== 200) return null;
  return html(asset.body, 200, asset.headers, "noindex");
}
