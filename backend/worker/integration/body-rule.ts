type Source = "custom" | "id" | "time";
type BodyRule = {
  action: "replace" | "append" | "create";
  path: string;
  value: string;
  source: Source;
};
/** Build a test JSON transformation rule with a literal or generated value. */
export function rule(
  action: BodyRule["action"],
  path: string,
  input: string | { source: Source } = "",
): BodyRule {
  return typeof input === "string"
    ? { action, path, value: input, source: "custom" }
    : { action, path, value: "", source: input.source };
}
