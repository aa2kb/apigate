/**
 * What APIGate is, in one place: used by the OpenAPI document (info.description) and /llms.txt (docs/api-docs.md).
 */
export const PRODUCT_NAME = "APIGate";

export const PRODUCT_SUMMARY =
  "APIGate is an API gateway for public and OAuth-protected APIs: add an endpoint, then call it with a gateway key. For an OAuth2 API, connect it once and APIGate stores, refreshes and adds the access token.";

/** Longer description in Markdown. `origin` is the public site, e.g. https://apigate.dev. */
export function productDetails(origin: string, appUrl = origin): string {
  return [
    "How it works:",
    "",
    "1. Sign in at " + appUrl + " with an email code and create a team.",
    "2. Add an endpoint: start with its destination URL. A public upstream needs nothing else; callers still use a gateway key.",
    "3. For an OAuth2 API, add an OAuth connection once (client ID, client secret, authorize URL, token URL, allowed upstream URL) and authorize it in the browser. APIGate keeps the tokens encrypted and refreshes them before they expire. Several endpoints can share one connection; they must send to its allowed host.",
    "4. Create a gateway key (`sgw_…`) and call the router. APIGate removes your key, adds `Authorization: Bearer <access token>` when the endpoint has a connection and forwards the call to the endpoint's destination URL.",
    "",
    "Each endpoint has its own route (method and gateway path on the team domain, e.g. `GET https://{slug}.apigate.dev/invoices`), timeout, rate limit, browser origins and request logging. Changing one endpoint never changes another that uses the same connection.",
    "",
    "Router URLs (any HTTP method, path and query are forwarded):",
    "",
    "- Team domain: `https://{slug}.apigate.dev/{integrationId}/api/router/{path}`",
    "- Custom domain: `https://api.example.com/{integrationId}/api/router/{path}`",
    "- App domain: `" + origin + "/{teamId}/{integrationId}/api/router/{path}`",
    "",
    "Authentication:",
    "",
    "- Router: `Authorization: Bearer sgw_…` (gateway key).",
    "- App API (`/api/*`): `Authorization: Bearer <Clerk session token>` from email-code sign-in, or `Authorization: Bearer apt_…` (an API token from your profile, which acts as you; the `apigate` CLI uses it). Team routes also need the right team role (member, admin or owner).",
    "",
    "Errors are JSON: `{ \"error\": { \"code\": \"…\", \"message\": \"…\" } }`.",
  ].join("\n");
}
