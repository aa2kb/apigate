import type { OpenApiLike, Schema } from "./open-api.ts";
import { resolveSchema } from "./resolve-schema.ts";

type SchemaTypes = { base: Schema; nullable: boolean; types: string[] };

function typeNames({ type }: Schema): string[] {
  if (Array.isArray(type)) return type;
  return type ? [type] : [];
}

function isNull({ types }: SchemaTypes): boolean {
  return types.length === 1 && types[0] === "null";
}

/** Type names of a schema, with null split out ("string | null", anyOf, nullable). */
export function schemaTypes(document: OpenApiLike, schema: Schema | undefined): SchemaTypes {
  const resolved = resolveSchema(document, schema);
  const alternatives = resolved.anyOf ?? resolved.oneOf;
  if (alternatives) {
    const parts = alternatives.map((alternative) => schemaTypes(document, alternative));
    return {
      base: parts.find((part) => !isNull(part))?.base ?? resolved,
      nullable: parts.some((part) => part.nullable || part.types.includes("null")),
      types: parts.flatMap((part) => part.types).filter((type) => type !== "null"),
    };
  }
  const names = typeNames(resolved);
  return {
    base: resolved,
    nullable: names.includes("null") || resolved.nullable === true,
    types: names.filter((type) => type !== "null"),
  };
}
