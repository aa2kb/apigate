import { isRouteWord } from "./is-route-word";
import { learnKey } from "./learn-key";
import type { Learned } from "./learn-key";
import { LEARN_MIN_DISTINCT, MAX_SEGMENTS } from "./model";
import { shapeSegments } from "./shape-segments";

/** Every value a path holds at a position that is not an ID and not a fixed word, with the position's key. */
function namedValues(path: string): { key: string; raw: string }[] {
  const segments = shapeSegments(path);
  if (segments.length === 0 || segments.length > MAX_SEGMENTS) return [];
  const shaped = segments.map((segment) => segment.shaped);
  return segments.flatMap(({ raw, isShape }, position) =>
    isShape || isRouteWord(raw) ? [] : [{ key: learnKey(shaped, position), raw }],
  );
}

/** Finds positions that take many different non-ID values under the same route, such as `/users/{name}/orders`. */
export function learnPositions(paths: Iterable<string>, minDistinct = LEARN_MIN_DISTINCT): Learned {
  const seen = new Map<string, Set<string>>();
  for (const path of paths) {
    for (const { key, raw } of namedValues(path)) {
      const values = seen.get(key) ?? new Set();
      seen.set(key, values);
      if (values.size < minDistinct) values.add(raw);
    }
  }
  const learned = new Set<string>();
  for (const [key, values] of seen) if (values.size >= minDistinct) learned.add(key);
  return learned;
}
