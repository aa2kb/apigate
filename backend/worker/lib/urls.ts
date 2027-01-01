/** Public origin without a trailing slash. */
export function publicOrigin(publicUrl: string): string {
  return publicUrl.replace(/\/+$/, "");
}

/** Origin of the web app (sign-in links and the return after Connect); the public URL when none is set. */
export function appOrigin(env: { PUBLIC_URL: string; APP_URL?: string }): string {
  return publicOrigin(env.APP_URL || env.PUBLIC_URL);
}

/** OAuth redirect URI registered in the provider (the redirect URI in the API provider's app settings). */
export function callbackUrl(publicUrl: string, teamId: string, integrationId: string): string {
  return `${publicOrigin(publicUrl)}/${teamId}/${integrationId}/api/callback`;
}

/** Base URL that callers append provider API paths to. */
export function routerUrl(publicUrl: string, teamId: string, integrationId: string): string {
  return `${publicOrigin(publicUrl)}/${teamId}/${integrationId}/api/router`;
}

/** Origin of a team host with the scheme and port of the public URL ("http://127.0.0.1:5188" + "acme.localhost" -> "http://acme.localhost:5188"). */
export function hostOrigin(publicUrl: string, host: string): string {
  const url = new URL(publicOrigin(publicUrl));
  url.hostname = host;
  return publicOrigin(url.origin);
}

/** Router base URL on a team host (team domain or custom domain): the team comes from the host. */
export function hostRouterUrl(origin: string, integrationId: string): string {
  return `${publicOrigin(origin)}/${integrationId}/api/router`;
}

/** App page of an integration (where the OAuth callback sends the browser back), at the root of the app host (no /app prefix). */
export function integrationPageUrl(
  appUrl: string,
  teamId: string,
  integrationId: string,
  params: Record<string, string> = {},
): string {
  const query = new URLSearchParams(params).toString();
  return `${publicOrigin(appUrl)}/teams/${teamId}/endpoints/${integrationId}${query ? `?${query}` : ""}`;
}

/** Public page the OAuth callback ends on. It says only "waiting" or "connected": nothing about the account or integration. */
export function connectDoneUrl(
  env: { PUBLIC_URL: string; APP_URL?: string },
  connected: boolean,
): string {
  return `${appOrigin(env)}/connect/done${connected ? "?ok=1" : ""}`;
}
