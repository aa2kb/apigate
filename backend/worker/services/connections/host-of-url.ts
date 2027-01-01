/** The host name of a URL in lower case; null when it is not a URL. */
export function hostOfUrl(url: string): string | null {
  return URL.parse(url)?.hostname.toLowerCase() ?? null;
}
