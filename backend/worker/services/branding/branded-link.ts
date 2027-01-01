/** Attach an optional public brand ID to an authorization link. */
export function brandedLink(link: string, publicId?: string): string {
  if (!publicId) return link;
  const url = new URL(link);
  url.searchParams.set("brand", publicId);
  return url.href;
}
