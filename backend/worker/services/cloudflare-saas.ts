/**
 * Cloudflare for SaaS custom hostnames on the apigate.dev zone (docs/team-domains.md).
 * Production: API token CF_SAAS_TOKEN (zone SSL and Certificates Edit) + CF_ZONE_ID.
 * Local: SAAS_MODE=simulate makes every hostname active at once, without calling Cloudflare.
 */

export type { HostnameStatus, SaasHostname, SaasClient } from "./cloudflare-saas/model";
export { toSaasHostname } from "./cloudflare-saas/to-saas-hostname";
export { createCloudflareSaas } from "./cloudflare-saas/create-cloudflare-saas";
export { createSimulatedSaas } from "./cloudflare-saas/create-simulated-saas";
export { saasClient } from "./cloudflare-saas/saas-client";
