import { isRouteWord } from "../../lib/path-groups";

const MAX_SEGMENTS = 8;
const WORDS: ReadonlySet<string> = new Set(
  "cases comments messages messaging inbox send delivery tickets contacts profiles tasks projects files jobs subscriptions customers teams organizations invoices payments sessions".split(
    " ",
  ),
);

/**
 * A path with only well-known words; null when none is left. Positive vocabulary only:
 * neither database IDs nor customer labels leave the Worker.
 */
export function sanitizePath(path: string): string | null {
  const segments = path
    .replace(/[?#].*$/s, "")
    .split("/")
    .slice(1);
  if (segments.length > MAX_SEGMENTS) return null;
  const safe = segments.map((segment) =>
    WORDS.has(segment) || isRouteWord(segment) ? segment.toLowerCase() : "{value}",
  );
  return safe.some((segment) => segment !== "{value}") ? `/${safe.join("/")}` : null;
}
