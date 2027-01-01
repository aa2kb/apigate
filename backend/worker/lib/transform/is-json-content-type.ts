/** True when the content type says the body is JSON (application/json, +json, case-insensitive). */
export function isJsonContentType(contentType: string | null | undefined): boolean {
  if (!contentType) return false;
  const base = contentType.replace(/;.*$/s, "").trim().toLowerCase();
  return base === "application/json" || base.endsWith("+json");
}
