import type { Connection } from "../../../db/schema";
import { hostOfUrl } from "./host-of-url";

/** Host of the connection's allowed upstream URL (providerConfig.apiBaseUrl), lower case; null when not set or not a URL. */
export function allowedHostOf(config: Connection["providerConfig"]): string | null {
  const url = config?.apiBaseUrl;
  return url ? hostOfUrl(url) : null;
}
