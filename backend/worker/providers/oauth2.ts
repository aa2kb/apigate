import { joinUrl } from "./join-url";
import { postTokenForm } from "./oauth2-token";
import type { TokenForm } from "./oauth2-token";
import type { OAuthProvider, ProviderContext } from "./types";

type OAuthSettings = {
  authorizeUrl: string;
  tokenUrl: string;
  apiBaseUrl: string;
  scope: string;
  clientAuth: "basic" | "body";
  apiKeyHeader: string;
};

/** Required URL settings of a custom OAuth2 integration (stored in provider_config). */
function config(ctx: ProviderContext): OAuthSettings {
  const c = ctx.providerConfig ?? {};
  const required = (key: string): string => {
    if (!c[key]) throw new Error(`Missing ${key} in provider settings`);
    return c[key];
  };
  return {
    authorizeUrl: required("authorizeUrl"),
    tokenUrl: required("tokenUrl"),
    apiBaseUrl: required("apiBaseUrl"),
    scope: c.scope ?? "",
    clientAuth: c.clientAuth === "basic" ? "basic" : "body",
    apiKeyHeader: c.apiKeyHeader ?? "",
  };
}

function tokenRequest(ctx: ProviderContext, form: Record<string, string>): TokenForm {
  const c = config(ctx);
  const base = { ...form, redirect_uri: ctx.redirectUri };
  if (c.clientAuth === "basic") {
    const basic = btoa(`${ctx.clientId}:${ctx.clientSecret}`);
    return { url: c.tokenUrl, form: base, headers: { Authorization: `Basic ${basic}` } };
  }
  return {
    url: c.tokenUrl,
    form: { ...base, client_id: ctx.clientId, client_secret: ctx.clientSecret },
    headers: {},
  };
}

/**
 * Any OAuth2 authorization-code API, configured from the UI (no code).
 * provider_config: authorizeUrl, tokenUrl, apiBaseUrl, scope?, clientAuth? ("body" | "basic"), apiKeyHeader?
 */
export const genericOAuth2Provider: OAuthProvider = {
  id: "oauth2",
  label: "Custom OAuth2 API",
  fields: [
    { name: "config.authorizeUrl", label: "Authorize URL", type: "url", required: true },
    { name: "config.tokenUrl", label: "Token URL", type: "url", required: true },
    { name: "config.apiBaseUrl", label: "API base URL", type: "url", required: true },
    { name: "config.scope", label: "Scope", type: "text", required: false },
    { name: "clientId", label: "Client ID", type: "text", required: true },
    { name: "clientSecret", label: "Client secret", type: "secret", required: true },
    {
      name: "config.testPath",
      label: "Test path",
      type: "text",
      required: false,
      placeholder: "v1/me",
      help: "A GET path used by the Test button (optional).",
    },
    {
      name: "config.apiKeyHeader",
      label: "Client ID header",
      type: "text",
      required: false,
      help: "Also send the client ID in this header on API calls (optional).",
    },
  ],

  authorizeUrl(ctx, state) {
    const c = config(ctx);
    const url = new URL(c.authorizeUrl);
    url.searchParams.set("client_id", ctx.clientId);
    url.searchParams.set("redirect_uri", ctx.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", state);
    if (c.scope) url.searchParams.set("scope", c.scope);
    return url.toString();
  },

  async exchangeCode(ctx, code, fetcher) {
    return postTokenForm(tokenRequest(ctx, { grant_type: "authorization_code", code }), fetcher);
  },

  async refresh(ctx, refreshToken, fetcher) {
    const form = { grant_type: "refresh_token", refresh_token: refreshToken };
    return postTokenForm(tokenRequest(ctx, form), fetcher);
  },

  upstreamUrl(ctx, path, search) {
    return joinUrl(config(ctx).apiBaseUrl, path, search);
  },

  signRequest(ctx, headers, accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
    const header = config(ctx).apiKeyHeader;
    if (header) headers.set(header, ctx.clientId);
  },

  testPath(ctx) {
    const path = ctx.providerConfig?.testPath;
    return path === undefined || path === "" ? null : path;
  },
};
