import { autoTemplate, isRouteWord, learnPositions, segmentsOf } from "../../lib/path-groups";
import type { GroupRule } from "../../lib/path-groups";

const SHOWN_ROUTES = 30;
const LONGEST_SHOWN = 32;

const isPersonal = (segment: string): boolean =>
  /[@%]/.test(segment) || (segment.length > LONGEST_SHOWN && !isRouteWord(segment));

/**
 * Routes the model may see: the current grouped routes of this team, with every ID, date and learned value masked,
 * and anything that looks personal (an @, %-encoding, a long value) masked too. Never headers, bodies or keys.
 */
export function maskedRoutes(rows: { path: string }[], rules: GroupRule[]): string[] {
  const learned = learnPositions(rows.map((row) => row.path));
  const routes = new Set<string>();
  for (const { path } of rows) {
    const segments = segmentsOf(autoTemplate(path, learned).template);
    const masked = segments.map((segment) => (isPersonal(segment) ? "{value}" : segment));
    routes.add(`/${masked.join("/")}`);
    if (routes.size >= SHOWN_ROUTES) break;
  }
  return [...routes, ...rules.map((rule) => rule.pattern)].slice(0, SHOWN_ROUTES + rules.length);
}
