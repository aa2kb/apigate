/** Lower-cases a hostname and strips a scheme, path, port and trailing dot ("https://API.acme.com/" -> "api.acme.com"). */
export function normalizeHostname(value: string): string {
  let host = value.trim().toLowerCase();
  host = host.replace(/^[a-z]+:\/\//, "");
  host = host.split(/[/?#]/)[0] ?? "";
  host = host.replace(/:\d+$/, "");
  return host.replace(/\.$/, "");
}

export { customHostnameProblem } from "./custom-hostname-problem";
