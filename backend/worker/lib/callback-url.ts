import { publicOrigin } from "./public-origin";

/** OAuth redirect URI registered in the provider (the redirect URI in the API provider's app settings). */
export function callbackUrl(publicUrl: string, teamId: string, integrationId: string): string {
  return `${publicOrigin(publicUrl)}/${teamId}/${integrationId}/api/callback`;
}
