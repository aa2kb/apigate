import { LABEL } from "./hostname-label";

const MAX_HOSTNAME_LENGTH = 253;
const MIN_LABELS = 3;
const TOP_LEVEL_DOMAIN = /^[a-z]{2,63}$/;

function isDomainName(labels: readonly string[]): boolean {
  return (
    labels.length > 1 &&
    labels.every((label) => LABEL.test(label)) &&
    TOP_LEVEL_DOMAIN.test(labels.at(-1) ?? "")
  );
}

/** What is wrong with how the domain is written. */
function spellingProblem(host: string): string | null {
  if (!host || host.length > MAX_HOSTNAME_LENGTH) return "Enter a domain such as api.example.com";
  if (host.includes("*")) return "Wildcard domains aren't supported";
  if (/^[\d.]+$/.test(host) || host.includes(":")) return "Enter a domain name, not an IP address";
  return isDomainName(host.split(".")) ? null : "Enter a domain such as api.example.com";
}

/**
 * Why a custom domain can't be added, or null when it is fine.
 * Needs at least three labels (api.acme.com): root domains can't take a CNAME at most DNS providers.
 */
export function customHostnameProblem(host: string, blocked: string[]): string | null {
  const problem = spellingProblem(host);
  if (problem) return problem;
  if (host.split(".").length < MIN_LABELS) return `Use a subdomain such as api.${host}`;
  const own = blocked.find((domain) => host === domain || host.endsWith(`.${domain}`));
  return own ? `Domains on ${own} can't be added` : null;
}
