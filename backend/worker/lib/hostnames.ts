/** Lower-cases a hostname and strips a scheme, path, port and trailing dot ("https://API.acme.com/" -> "api.acme.com"). */
export function normalizeHostname(value: string): string {
  let host = value.trim().toLowerCase();
  host = host.replace(/^[a-z]+:\/\//, "");
  host = host.split(/[/?#]/)[0] ?? "";
  host = host.replace(/:\d+$/, "");
  return host.replace(/\.$/, "");
}

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** Hostname of a URL or Host header without the port. */
export function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase();
}

/** The team label of `{label}.{baseDomain}`, else null. */
export function slugFromHost(host: string, baseDomain: string): string | null {
  const suffix = `.${baseDomain}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  return LABEL.test(label) ? label : null;
}

/**
 * Why a custom domain can't be added, or null when it is fine.
 * Needs at least three labels (api.acme.com): root domains can't take a CNAME at most DNS providers.
 */
export function customHostnameProblem(host: string, blocked: string[]): string | null {
  if (!host || host.length > 253) return "Enter a domain such as api.example.com";
  if (host.includes("*")) return "Wildcard domains aren't supported";
  if (/^[\d.]+$/.test(host) || host.includes(":")) return "Enter a domain name, not an IP address";
  const labels = host.split(".");
  if (
    labels.length < 2 ||
    !labels.every((l) => LABEL.test(l)) ||
    !/^[a-z]{2,63}$/.test(labels.at(-1) ?? "")
  ) {
    return "Enter a domain such as api.example.com";
  }
  if (labels.length < 3) return `Use a subdomain such as api.${host}`;
  const own = blocked.find((d) => host === d || host.endsWith(`.${d}`));
  if (own) return `Domains on ${own} can't be added`;
  return null;
}
