import type { BodyRule, DirectionRules, HeaderRule, Transform } from "./model";

function normalizeHeaderRule({ action, name, value, source }: HeaderRule): HeaderRule {
  if (action === "remove") return { action, name: name.trim(), value: "", source: "custom" };
  return { action: "set", name: name.trim(), value: source === "custom" ? value : "", source };
}

function normalizeBodyRule({ action, path, value, source }: BodyRule): BodyRule {
  return {
    action,
    path: path.trim(),
    value: source === "custom" ? value.trim() : "",
    source,
  };
}

function normalizeDirection({ headers, body }: DirectionRules): DirectionRules {
  return {
    headers: headers.map((rule) => normalizeHeaderRule(rule)),
    body: body.map((rule) => normalizeBodyRule(rule)),
  };
}

/** Cleans rules for storage: names are trimmed, unused values are emptied, so equal rules compare equal. */
export function normalizeTransform(transform: Transform): Transform {
  return {
    request: normalizeDirection(transform.request),
    response: normalizeDirection(transform.response),
  };
}
