import { isReservedSlug } from "./reserved-slugs";

export const SLUG_MIN = 3;

export const SLUG_MAX = 32;

/** Why a slug can't be used, or null when it is valid (availability is checked separately). */
export function slugProblem(slug: string): string | null {
  if (slug.length < SLUG_MIN || slug.length > SLUG_MAX) {
    return `Use ${SLUG_MIN}–${SLUG_MAX} characters`;
  }
  if (!/^[a-z0-9-]+$/.test(slug)) return "Use only letters, numbers and hyphens";
  if (slug.startsWith("-") || slug.endsWith("-")) return "Can't start or end with a hyphen";
  if (slug.includes("--")) return "Can't contain two hyphens in a row";
  if (isReservedSlug(slug)) return "This name is reserved";
  return null;
}
