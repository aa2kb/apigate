import type { Field } from "../api/operation.ts";
import { parseFieldValue } from "../api/parse-field-value.ts";
import { CliError } from "../cli-error.ts";
import type { Flags } from "../flags.ts";

/** The name and value of every given flag. A required one that is missing stops the command. */
export function fieldValues(fields: readonly Field[], flags: Flags): [string, unknown][] {
  return fields.flatMap((field) => {
    const text = flags.get(field.flag);
    if (text !== undefined) return [[field.name, parseFieldValue(field, text)]];
    if (field.required) throw new CliError(`Missing --${field.flag}`);
    return [];
  });
}
