import { publicOrigin } from "./public-origin";

/** Router base URL on a team host (team domain or custom domain): the team comes from the host. */
export function hostRouterUrl(origin: string, integrationId: string): string {
  return `${publicOrigin(origin)}/${integrationId}/api/router`;
}
