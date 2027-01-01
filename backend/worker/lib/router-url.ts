import { publicOrigin } from "./public-origin";

/** Base URL that callers append provider API paths to. */
export function routerUrl(publicUrl: string, teamId: string, integrationId: string): string {
  return `${publicOrigin(publicUrl)}/${teamId}/${integrationId}/api/router`;
}
