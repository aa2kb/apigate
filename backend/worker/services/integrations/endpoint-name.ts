import { blankToNull } from "../blank-to-null";

const MAX_NAME = 80;

/** Name from the URL: the last path segment, else the host. */
function inferName(upstreamUrl: string): string {
  const url = new URL(upstreamUrl);
  const last = url.pathname.split("/").findLast(Boolean);
  return decodeURIComponent(last ?? url.hostname);
}

/** The name people gave an endpoint, or one taken from its destination. */
export function endpointName(name: string | undefined, upstreamUrl: string): string {
  return (blankToNull(name?.trim()) ?? inferName(upstreamUrl)).slice(0, MAX_NAME);
}
