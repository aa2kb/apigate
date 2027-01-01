import { isRecord } from "../is-record";
import { parseJson } from "../parse-json";
import { emptyTransform } from "./empty-transform";
import type { BodyRule, DirectionRules, HeaderRule, Transform } from "./model";

// Every rule was checked before it was saved, so reading one back only needs the list itself.
function isRuleList<Rule extends HeaderRule | BodyRule>(value: unknown): value is Rule[] {
  return Array.isArray(value);
}

function storedSide(side: unknown): DirectionRules {
  if (!isRecord(side)) return { headers: [], body: [] };
  return {
    headers: isRuleList<HeaderRule>(side.headers) ? side.headers : [],
    body: isRuleList<BodyRule>(side.body) ? side.body : [],
  };
}

/** Reads a stored transform (any JSON text) back into the shape; unknown or broken values become no rules. */
export function parseStoredTransform(text: string | null | undefined): Transform {
  if (!text) return emptyTransform();
  const raw = parseJson(text);
  return isRecord(raw)
    ? { request: storedSide(raw.request), response: storedSide(raw.response) }
    : emptyTransform();
}
