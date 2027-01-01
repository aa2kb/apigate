type Row = Readonly<Record<string, unknown>>;

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null;
}

/** Nested values have no place in a table, so only columns with simple values show. */
function simpleColumns(row: Row): string[] {
  return Object.keys(row).filter((name) => typeof row[name] !== "object" || row[name] === null);
}

function cellText(value: unknown): string {
  const text = String(value);
  return value === null || value === undefined ? "" : text;
}

/** Lines up a list of objects in columns. */
export function formatTable(values: readonly unknown[]): string {
  const rows = values.filter((value) => isRow(value));
  const columns = [...new Set(rows.flatMap((row) => simpleColumns(row)))];
  const lines = [columns, ...rows.map((row) => columns.map((name) => cellText(row[name])))];
  const widths = columns.map((_, i) => Math.max(...lines.map((cells) => cells[i]?.length ?? 0)));
  return lines
    .map((cells) => cells.map((cell, i) => cell.padEnd(widths[i] ?? 0)))
    .map((cells) => cells.join("  ").trimEnd())
    .join("\n");
}
