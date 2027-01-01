function hasFields(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function firstAnswer(value: unknown): unknown {
  if (!hasFields(value) || value.choices == null) throw new TypeError("Missing review choices");
  if (!hasFields(value.choices)) return "";
  const first = value.choices[0];
  if (first == null) return "";
  if (!hasFields(first) || first.message == null) throw new TypeError("Missing review message");
  return hasFields(first.message) ? (first.message.content ?? "") : "";
}

/** Read the decision array. Each reviewer checks its size and the permitted values for each item. */
export function readReviewList(reply: unknown, key: "approved" | "matches"): unknown[] {
  const result: unknown = JSON.parse(String(firstAnswer(reply)));
  if (result === null) throw new TypeError("Missing review result");
  if (!hasFields(result) || !Array.isArray(result[key])) {
    throw new Error("Expected a list of review decisions");
  }
  return result[key];
}
