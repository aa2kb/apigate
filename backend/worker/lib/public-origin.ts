/** Public origin without a trailing slash. */
export function publicOrigin(publicUrl: string): string {
  return publicUrl.replace(/\/+$/, "");
}
