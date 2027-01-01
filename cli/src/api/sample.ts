import { fieldPlaceholder } from "./field-placeholder.ts";
import type { Field, Operation } from "./operation.ts";

/** Quotes a value only when a shell would change it. */
function quote(value: string): string {
  return /^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll("'", String.raw`'\''`)}'`;
}

function sampleValue(field: Field): string {
  const example = String(field.example);
  return field.example === undefined || field.kind === "json"
    ? fieldPlaceholder(field)
    : quote(example);
}

function sampleFlag(field: Field): string {
  return field.kind === "boolean" ? `--${field.flag}` : `--${field.flag} ${sampleValue(field)}`;
}

/** The example for the API reference (OpenAPI x-codeSamples): required flags only, example values where the schema has them. */
export function sample(operation: Operation): string {
  return [
    "apigate",
    ...operation.command,
    ...operation.positional.map((field) => sampleValue(field)),
    ...(operation.teamScoped ? ["--team", operation.teamExample] : []),
    ...[...operation.query, ...operation.body]
      .filter((field) => field.required)
      .map((field) => sampleFlag(field)),
    ...(operation.rawBody ? ["--file", "./photo.webp"] : []),
    ...(operation.path === "/api/logos/{file}" ? ["--out", "./logo.png"] : []),
  ].join(" ");
}
