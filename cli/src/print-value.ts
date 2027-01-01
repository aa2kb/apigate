import { formatTable } from "./format-table.ts";
import type { Io } from "./io.ts";

/** Prints a reply as JSON, or as a table when it is a list and the user asked for one. */
export function printValue(io: Io, value: unknown, format: string | undefined): void {
  const text =
    format === "table" && Array.isArray(value)
      ? formatTable(value)
      : JSON.stringify(value, null, 2);
  io.out(`${text}\n`);
}
