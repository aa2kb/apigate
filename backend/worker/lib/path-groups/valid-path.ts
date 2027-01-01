const MAX_PATH_LENGTH = 256;

/** True for a path without empty segments, spaces, a query or a fragment, up to 256 characters. */
export function validPath(path: string): boolean {
  return /^\/(?:[^\s/?#]+(?:\/[^\s/?#]+)*)?$/.test(path) && path.length <= MAX_PATH_LENGTH;
}
