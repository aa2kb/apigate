import { randomId } from "./random-id";

/** Random 8-character label for a new team, e.g. "k3j9x2ab". */
export function randomSlug(): string {
  return randomId(8);
}

export { normalizeSlug } from "./normalize-slug";
export { slugProblem } from "./slug-problem";
