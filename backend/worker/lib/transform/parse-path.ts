const PATH_SEGMENT = /^(?:[A-Za-z_][A-Za-z0-9_-]*|0|[1-9][0-9]*)$/;
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(["__proto__", "prototype", "constructor"]);

/** The keys and array positions of a JSON path such as `user.roles.0`, or null when it is not valid. */
export function parsePath(path: string): string[] | null {
  if (!path) return null;
  const segments = path.split(".");
  return segments.every((part) => PATH_SEGMENT.test(part) && !FORBIDDEN_KEYS.has(part))
    ? segments
    : null;
}
