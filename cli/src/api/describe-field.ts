import type { OpenApiLike, Schema } from "./open-api.ts";
import type { Field, FieldKind } from "./operation.ts";
import { schemaTypes } from "./schema-types.ts";

/** What the document says about one parameter or body property. */
export type FieldSource = {
  readonly description?: string | undefined;
  readonly name: string;
  readonly required: boolean;
  readonly schema: Schema | undefined;
};

const KINDS: ReadonlyMap<string, FieldKind> = new Map([
  ["boolean", "boolean"],
  ["integer", "number"],
  ["number", "number"],
  ["string", "string"],
]);

/** `expiresAt` and `expires_at` both become `expires-at`. */
function flagName(name: string): string {
  return name
    .replaceAll(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replaceAll("_", "-")
    .toLowerCase();
}

/** A field with one simple type takes plain text. Every other field takes JSON. */
function fieldKind(types: readonly string[]): FieldKind {
  const [only = "", ...others] = types;
  return others.length === 0 ? (KINDS.get(only) ?? "json") : "json";
}

/** Turns one parameter or body property into an argument or flag. */
export function describeField(document: OpenApiLike, source: FieldSource): Field {
  const { base, nullable, types } = schemaTypes(document, source.schema);
  const choices = base.enum?.filter((choice) => typeof choice === "string") ?? [];
  return {
    name: source.name,
    flag: flagName(source.name),
    kind: fieldKind(types),
    required: source.required,
    nullable,
    description: source.description ?? base.description,
    example: base.example,
    ...(choices.length > 0 ? { choices } : {}),
  };
}
