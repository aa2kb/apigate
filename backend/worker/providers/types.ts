/** Decrypted settings of one integration, as a provider needs them. */
export type ProviderContext = {
  clientId: string;
  clientSecret: string;
  providerConfig: Record<string, string> | null;
  /** This integration's callback URL (OAuth redirect_uri). */
  redirectUri: string;
};

export type TokenSet = {
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
};

export type AccountInfo = { userId?: string; name?: string; email?: string };

/** A field the "edit integration" form shows for this provider. */
export type ProviderField = {
  name: "clientId" | "clientSecret" | `config.${string}`;
  label: string;
  type: "text" | "secret" | "url";
  required: boolean;
  help?: string;
  placeholder?: string;
};

/**
 * An OAuth2 authorization-code API the gateway can route to.
 * Callback, router, token storage, refresh and the Durable Object are shared by all providers.
 */
export type OAuthProvider = {
  id: string;
  label: string;
  fields: ProviderField[];
  authorizeUrl(ctx: ProviderContext, state: string): string;
  exchangeCode(ctx: ProviderContext, code: string, fetcher?: typeof fetch): Promise<TokenSet>;
  refresh(ctx: ProviderContext, refreshToken: string, fetcher?: typeof fetch): Promise<TokenSet>;
  upstreamUrl(ctx: ProviderContext, path: string, search: string): string;
  signRequest(ctx: ProviderContext, headers: Headers, accessToken: string): void;
  describeAccount?(
    ctx: ProviderContext,
    accessToken: string,
    fetcher?: typeof fetch,
  ): Promise<AccountInfo>;
  /** Path of a cheap "who am I" call used by the Test button (null = not supported). */
  testPath(ctx: ProviderContext): string | null;
};

/** Thrown when the provider's token endpoint refuses a request. */
export class TokenEndpointError extends Error {
  readonly status: number;
  readonly detail: string;
  constructor(status: number, detail: string) {
    super(`Token endpoint returned ${status}: ${detail}`);
    this.status = status;
    this.detail = detail;
  }
}
