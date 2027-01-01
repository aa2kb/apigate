import { fieldPlaceholder } from "./field-placeholder.ts";
import type { Field, Operation } from "./operation.ts";

function markOptional(flag: string, field: Field): string {
  return field.required ? flag : `[${flag}]`;
}

function valueFlag(field: Field): string {
  return markOptional(`--${field.flag} ${fieldPlaceholder(field)}`, field);
}

function bodyFlag(field: Field): string {
  return field.kind === "boolean" ? markOptional(`--${field.flag}`, field) : valueFlag(field);
}

/** One line of syntax: `apigate keys create --team <teamId> --name <name> [--expires-at <number>]`. */
export function usage(operation: Operation): string {
  return [
    "apigate",
    ...operation.command,
    ...operation.positional.map((field) => `<${field.name}>`),
    ...(operation.teamScoped ? ["[--team <teamId>]"] : []),
    ...operation.query.map((field) => valueFlag(field)),
    ...operation.body.map((field) => bodyFlag(field)),
    ...(operation.rawBody ? ["--file <path>"] : []),
    ...(operation.path === "/api/logos/{file}" ? ["--out <path>"] : []),
  ].join(" ");
}
