/**
 * First check on a caller's path: no `..` segment and no scheme, even when the slashes are still encoded and
 * only the provider would decode them. `joinUrl` checks the final URL.
 */
export function isSafePath(path: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch (error) {
    if (error instanceof URIError) return false;
    throw error;
  }
  const segments = decoded.replaceAll(/[\t\r\n]/g, "").split(/[/\\]/);
  return !segments.includes("..") && !/^[a-z]+:/i.test(path.replace(/^\/+/, ""));
}
