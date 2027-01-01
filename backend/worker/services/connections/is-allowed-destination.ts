import type { Connection } from "../../../db/schema";
import { allowedHostOf } from "./allowed-host";
import { hostOfUrl } from "./host-of-url";

/** True when a destination is on the allowed host of the connection. */
export function isAllowedDestination(
  { providerConfig }: Pick<Connection, "providerConfig">,
  upstreamUrl: string,
): boolean {
  return allowedHostOf(providerConfig) === hostOfUrl(upstreamUrl);
}
