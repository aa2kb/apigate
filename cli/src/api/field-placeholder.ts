import type { Field } from "./operation.ts";

/** Shows what a field takes: `<name>`, `<json>` or its choices. */
export function fieldPlaceholder(field: Field): string {
  if (field.choices) return `<${field.choices.join("|")}>`;
  return field.kind === "json" ? "<json>" : `<${field.name}>`;
}
