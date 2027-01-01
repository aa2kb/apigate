import { badRequest } from "../lib/bad-request";

/**
 * True when the path actually sent could still step up on a provider that decodes it again: a ".." segment,
 * also as "..;x" (a path parameter to some servers), or encoding that cannot be read.
 */
function climbs(sent: string): boolean {
  try {
    return decodeURIComponent(sent)
      .split(/[/\\]/)
      .some((segment) => segment.split(";")[0] === "..");
  } catch (error) {
    if (error instanceof URIError) return true;
    throw error;
  }
}

/**
 * Joins a base URL and a request path + query string, and returns the URL exactly as it will be sent.
 * The URL parser reads `\` as `/`, drops tabs and newlines and treats `%2e` as a dot, so the check is on
 * its result: it must stay under base + "/".
 */
export function joinUrl(base: string, path: string, search: string): string {
  const cleanBase = base.replace(/\/+$/, "");
  const root = new URL(`${cleanBase}/`);
  const rest = path.replace(/^\/+/, "");
  const bare = path === "" || path === "/";
  // Nothing after the router URL (or only its slash): call the destination exactly as entered, without a trailing slash.
  const url = new URL(bare ? `${cleanBase}${search}` : `${cleanBase}/${rest}${search}`);
  const pathname = bare ? `${url.pathname.replace(/\/$/, "")}/` : url.pathname;
  if (
    url.origin !== root.origin ||
    !pathname.startsWith(root.pathname) ||
    climbs(pathname.slice(root.pathname.length))
  ) {
    throw badRequest("Path must stay under the API base URL");
  }
  return url.href;
}
