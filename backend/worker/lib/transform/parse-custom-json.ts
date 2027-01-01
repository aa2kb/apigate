import { parseJson } from "../parse-json";

/** Parses a custom JSON value (any JSON type: string, number, boolean, null, array, object). */
export function parseCustomJson(text: string): { ok: true; value: unknown } | { ok: false } {
  const value = parseJson(text);
  return value === undefined ? { ok: false } : { ok: true, value };
}
