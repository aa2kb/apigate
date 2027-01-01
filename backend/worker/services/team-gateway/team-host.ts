/** The team domain, e.g. "k3j9x2ab.apigate.dev". */
export function teamHost(slug: string, baseDomain: string): string {
  return `${slug}.${baseDomain}`;
}
