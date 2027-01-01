import type { Field } from "./operation.ts";

function parseBoolean(field: Field, text: string | true): boolean {
  if (text === true || text === "true") return true;
  if (text === "false") return false;
  throw new Error(`--${field.flag} must be true or false`);
}

function parseNumber(field: Field, text: string): number {
  const number = Number(text);
  if (text.trim() === "" || !Number.isFinite(number)) {
    throw new Error(`--${field.flag} must be a number`);
  }
  return number;
}

function parseJson(field: Field, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`--${field.flag} must be valid JSON`, { cause: error });
  }
}

function parseChoice(field: Field, text: string): string {
  if (field.choices && !field.choices.includes(text)) {
    throw new Error(`--${field.flag} must be one of: ${field.choices.join(", ")}`);
  }
  return text;
}

/** Converts a flag's text to the JSON value of its field. Throws a short message on bad input. */
export function parseFieldValue(field: Field, text: string | true): unknown {
  if (field.nullable && text === "null") return null;
  if (field.kind === "boolean") return parseBoolean(field, text);
  if (text === true) throw new Error(`--${field.flag} needs a value`);
  if (field.kind === "number") return parseNumber(field, text);
  return field.kind === "json" ? parseJson(field, text) : parseChoice(field, text);
}
