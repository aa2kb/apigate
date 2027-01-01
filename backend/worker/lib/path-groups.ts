/**
 * Path grouping engine (docs/path-groups.md). Pure functions, no I/O.
 *
 * Raw request paths such as `/task/8841/dessert` become one route such as `/task/{id}/dessert`.
 * Order of precedence: explicit rules (oldest first) → learned positions → format rules.
 */

import { MAX_NAME_LENGTH } from "./path-groups/model";

/** Why a group cannot have this name, or null when it can. */
export function validateName(name: string): string | null {
  const text = name.trim();
  if (!text) return "Give the group a name.";
  if (text.length > MAX_NAME_LENGTH) return `Use at most ${MAX_NAME_LENGTH} characters.`;
  // oxlint-disable-next-line no-control-regex -- this check exists to find control characters in a name
  if (/[\u0000-\u001F\u007F]/.test(text)) return "The name cannot contain control characters.";
  return null;
}

export { autoTemplate } from "./path-groups/auto-template";
export { buildResolver } from "./path-groups/build-resolver";
export { compileRule } from "./path-groups/compile-rule";
export { isRouteWord } from "./path-groups/is-route-word";
export { learnPositions } from "./path-groups/learn-positions";
export { previewRule } from "./path-groups/preview-rule";
export type { Preview } from "./path-groups/preview-rule";
export { resolvePath } from "./path-groups/resolve-path";
export { segmentsOf } from "./path-groups/segments-of";
export { MAX_NAME_LENGTH, MAX_RULES_PER_TEAM, METHOD_CHOICES } from "./path-groups/model";
export type { GroupRule, RuleDef, RuleKind, RuleMethod, Source } from "./path-groups/model";
