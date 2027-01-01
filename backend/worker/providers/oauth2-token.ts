import { badRequest } from "../lib/errors";
import { parseJson } from "../lib/parse-json";
import { TokenEndpointError } from "./types";
import type { TokenSet } from "./types";

/** Parses a standard OAuth2 token response (expires_in may be a string). */
export function parseTokenResponse(body: Record<string, unknown>): TokenSet {
  const accessToken = body.access_token;
  if (typeof accessToken !== "string" || !accessToken) {
    throw new TokenEndpointError(200, "No access_token in response");
  }
  const expires = Number(body.expires_in);
  return {
    accessToken,
    refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null,
    tokenType: typeof body.token_type === "string" ? body.token_type : "Bearer",
    expiresIn: Number.isFinite(expires) && expires > 0 ? expires : 3600,
  };
}

function tokenFields(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Short, secret-free description of an error body. */
function describeError(text: string): string {
  const json = parseJson(text);
  if (json === undefined || json === null) return text.slice(0, 200) || "error";
  if (!tokenFields(json)) return "error";
  return String(json.error_description ?? json.error ?? json.message ?? "error").slice(0, 200);
}

/** POSTs a form to a token endpoint and parses the result. */
export async function postTokenForm(
  url: string,
  form: Record<string, string>,
  fetcher: typeof fetch = fetch,
  headers: Record<string, string> = {},
): Promise<TokenSet> {
  const res = await fetcher(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      ...headers,
    },
    body: new URLSearchParams(form),
  });
  const text = await res.text();
  if (!res.ok) throw new TokenEndpointError(res.status, describeError(text));
  try {
    const data: unknown = JSON.parse(text);
    if (data === null) throw new TokenEndpointError(res.status, "Token response was not JSON");
    return parseTokenResponse(tokenFields(data) ? data : {});
  } catch (error) {
    if (error instanceof TokenEndpointError) throw error;
    throw new TokenEndpointError(res.status, "Token response was not JSON");
  }
}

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
