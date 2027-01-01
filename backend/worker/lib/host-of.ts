/** Hostname of a URL or Host header without the port. */
export function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase();
}
