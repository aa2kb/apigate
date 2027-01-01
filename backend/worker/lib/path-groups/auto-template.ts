import { isRouteWord } from "./is-route-word";
import { learnKey } from "./learn-key";
import type { Learned } from "./learn-key";
import { MAX_SEGMENTS } from "./model";
import type { Source } from "./model";
import { shapeSegments } from "./shape-segments";

/** Route for a path without explicit rules. */
export function autoTemplate(
  path: string,
  learned: Learned = new Set(),
): { template: string; source: Source } {
  if (path === "/") return { template: "/", source: "Direct" };
  const segments = shapeSegments(path);
  if (segments.length > MAX_SEGMENTS) return { template: path, source: "Direct" };
  const shaped = segments.map((segment) => segment.shaped);
  const route = segments.map((segment, index) => {
    if (segment.isShape || isRouteWord(segment.raw)) return segment.shaped;
    return learned.has(learnKey(shaped, index)) ? "{param}" : segment.shaped;
  });
  const template = `/${route.join("/")}`;
  return { template, source: template === path ? "Direct" : "Auto" };
}
