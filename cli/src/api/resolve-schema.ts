import type { OpenApiLike, Schema } from "./open-api.ts";

/** A schema that points to itself ends here instead of looping forever. */
const MAX_REFERENCES = 8;

/** Follows references to the schema they name. An unknown name gives an empty schema. */
export function resolveSchema(document: OpenApiLike, schema: Schema | undefined): Schema {
  let resolved = schema ?? {};
  for (let i = 0; i < MAX_REFERENCES && resolved.$ref; i++) {
    const name = resolved.$ref.split("/").pop() ?? "";
    resolved = document.components?.schemas?.[name] ?? {};
  }
  return resolved;
}
