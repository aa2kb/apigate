import { isRouteWord, METHOD_CHOICES } from "../../lib/path-groups";

const LONGEST_ROUTE = 12;

/** The route of a request without the values in it: `GET /users/{id}`. */
export function describeRoute(method: string, path: string): string {
  const parts = path.slice(1).split("/").slice(0, LONGEST_ROUTE);
  const safe = parts.map((part) => (part === "" || isRouteWord(part) ? part : "{id}"));
  const known = METHOD_CHOICES.find((choice) => choice === method) ?? "OTHER";
  return `${known} /${safe.join("/")}`;
}
