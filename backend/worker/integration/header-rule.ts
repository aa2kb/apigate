type Source = "custom" | "id" | "time";
type HeaderRule = { action: "set" | "remove"; name: string; value: string; source: Source };
/** Build a test header rule for a custom or generated value. */
export function header(
  action: HeaderRule["action"],
  name: string,
  input: string | { source: Source } = "",
): HeaderRule {
  return typeof input === "string"
    ? { action, name, value: input, source: "custom" }
    : { action, name, value: "", source: input.source };
}
