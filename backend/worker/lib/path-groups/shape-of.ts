import { isRouteWord } from "./is-route-word";

/** Format-based variable for one segment: `id`, `date` or null for a fixed word. */
export function shapeOf(segment: string): "id" | "date" | null {
  if (isRouteWord(segment)) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(segment)) return "date";
  if (/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(segment)) return "id";
  if (
    /^\d+$|^[a-f0-9]{16,}$|^[a-z]{2,8}_[\da-z]{5,}$|^(?=.*\d)(?=.*[a-z])[\da-z]{6,}$/i.test(segment)
  ) {
    return "id";
  }
  return null;
}
