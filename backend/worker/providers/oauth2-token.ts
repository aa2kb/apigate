import { isRecord } from "../lib/is-record";
import { parseJson } from "../lib/parse-json";
import { TokenEndpointError } from "./token-endpoint-error";
import type { TokenSet } from "./types";

/** How long a token lives when the provider does not say. */
const DEFAULT_LIFETIME_SECONDS = 3600;
const MAX_DESCRIPTION = 200;

/** Parses a standard OAuth2 token response (expires_in may be a string). */
function parseTokenResponse(body: Record<string, unknown>): TokenSet {
  const accessToken = body.access_token;
  if (typeof accessToken !== "string" || !accessToken) {
    throw new TokenEndpointError(200, "No access_token in response");
  }
  const expires = Number(body.expires_in);
  return {
    accessToken,
    refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null,
    tokenType: typeof body.token_type === "string" ? body.token_type : "Bearer",
    expiresIn: Number.isFinite(expires) && expires > 0 ? expires : DEFAULT_LIFETIME_SECONDS,
  };
}

/** Short, secret-free description of an error body. */
function describeError(text: string): string {
  const json = parseJson(text);
  if (json === undefined || json === null) return text.slice(0, MAX_DESCRIPTION) || "error";
  if (!isRecord(json)) return "error";
  const described: unknown = json.error_description ?? json.error ?? json.message ?? "error";
  return String(described).slice(0, MAX_DESCRIPTION);
}

/** One form for a token endpoint, with the headers that sign it. */
export type TokenForm = {
  url: string;
  form: Record<string, string>;
  headers: Record<string, string>;
};

/** POSTs a form to a token endpoint and parses the result. */
export async function postTokenForm(
  { url, form, headers }: TokenForm,
  fetcher: typeof fetch = fetch,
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
    return parseTokenResponse(isRecord(data) ? data : {});
  } catch (error) {
    if (error instanceof TokenEndpointError) throw error;
    throw new TokenEndpointError(res.status, "Token response was not JSON");
  }
}
