import { badRequest } from "../../lib/errors";

const IP_ADDRESS = /^[\d.]+$|^\[/;
const LOCAL_NAME = /(?:^|\.)localhost$|\.local$|\.internal$/;

/** An https URL without credentials or fragment, on a public host name. Returns it as the URL parser writes it, without a trailing slash. */
export function normalizeUpstreamUrl(value: string): string {
  const url = URL.parse(value.trim());
  if (!url) throw badRequest("Enter the destination as a full https:// URL.");
  if (url.protocol !== "https:") throw badRequest("The destination must be an https:// URL.");
  if (url.username || url.password) {
    throw badRequest("The destination can't contain a user name or password.");
  }
  if (url.hash) throw badRequest("The destination can't contain a # fragment.");
  const host = url.hostname.toLowerCase();
  if (IP_ADDRESS.test(host) || LOCAL_NAME.test(host)) {
    throw badRequest("Use a public host name, not an IP address or a local name.");
  }
  return url.href.replace(/\/+$/, "") || url.origin;
}
