/**
 * Reusable origin credentials that need no sign-in: an API key in a custom header, a Bearer token or Basic authentication.
 * They live in the `connections` table next to OAuth connections: the secret is encrypted in `client_secret_enc`
 * (the Basic user name in `client_id`), the custom header name and the allowed destination are in `provider_config`.
 */
const STATIC_PROVIDERS = ["api_key", "bearer", "basic"] as const;
export type StaticProvider = (typeof STATIC_PROVIDERS)[number];

/** True for a saved credential, false for a connection that someone signs in to. */
export function isStaticProvider(provider: string): provider is StaticProvider {
  const known: readonly string[] = STATIC_PROVIDERS;
  return known.includes(provider);
}
