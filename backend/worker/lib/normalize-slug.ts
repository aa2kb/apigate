/** Lower-cases and trims a slug typed by a person. */
export function normalizeSlug(value: string): string {
  return value.trim().toLowerCase();
}
