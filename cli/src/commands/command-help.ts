import type { Field, Operation } from "../api/operation.ts";
import { usage } from "../api/usage.ts";

const SIGN_IN_HELP: Readonly<Record<Operation["auth"], readonly string[]>> = {
  gatewayKey: ["", "Needs a gateway key: --key or APIGATE_GATEWAY_KEY."],
  none: [],
  token: ["", "Needs a signed-in identity: APIGATE_TOKEN or `apigate login`."],
};

function argumentLine(field: Field): string {
  return `  <${field.name}>  ${field.description ?? ""}`.trimEnd();
}

function flagLine(field: Field): string {
  const required = field.required ? " (required)" : "";
  const choices = field.choices ? ` One of: ${field.choices.join(", ")}.` : "";
  return `  --${field.flag}${required}  ${field.description ?? ""}${choices}`.trimEnd();
}

function section(title: string, lines: readonly string[]): readonly string[] {
  return lines.length > 0 ? ["", title, ...lines] : [];
}

/** The help of one command: what it does, its syntax, arguments and flags. */
export function commandHelp(operation: Operation): string {
  const argumentLines = operation.positional.map((field) => argumentLine(field));
  const flagLines = [...operation.query, ...operation.body].map((field) => flagLine(field));
  const lines = [
    operation.summary,
    "",
    `Usage: ${usage(operation)}`,
    "",
    `API: ${operation.method} ${operation.path}`,
    ...(operation.description ? ["", operation.description] : []),
    ...section("Arguments:", argumentLines),
    ...section("Flags:", flagLines),
    ...SIGN_IN_HELP[operation.auth],
  ];
  return `${lines.join("\n")}\n`;
}
