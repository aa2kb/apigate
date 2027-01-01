import { getTableName } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { getTableConfig } from "drizzle-orm/pg-core";

type Relation = { from: string; to: string; label: string; optional: boolean };

/** Key markers for one column: PK, FK, UK. */
function keysOf(table: PgTable, column: string): string[] {
  const cfg = getTableConfig(table);
  const field = cfg.columns.find((candidate) => candidate.name === column);
  if (!field) throw new Error(`Unknown database column: ${column}`);
  const composite = cfg.primaryKeys.some((pk) => pk.columns.some((c) => c.name === column));
  const fk = cfg.foreignKeys.some((f) => f.reference().columns.some((c) => c.name === column));
  const unique =
    field.isUnique ||
    cfg.indexes.some(
      ({ config: { columns, unique: isUnique } }) =>
        isUnique &&
        columns.length === 1 &&
        columns.some((indexed) => "name" in indexed && indexed.name === column),
    );
  return [
    field.primary || composite ? "PK" : "",
    fk ? "FK" : "",
    unique && !field.primary ? "UK" : "",
  ].filter(Boolean);
}

/** One Mermaid entity block. */
function entity(table: PgTable): string {
  const cfg = getTableConfig(table);
  const rows = cfg.columns.map((c) => {
    const keys = keysOf(table, c.name).join(", ");
    const note = c.notNull ? "" : ' "nullable"';
    return `        ${c.getSQLType().replace(/ .*$/s, "").toLowerCase()} ${c.name}${keys ? ` ${keys}` : ""}${note}`;
  });
  return [`    ${cfg.name} {`, ...rows, "    }"].join("\n");
}

/** Foreign-key relations, one per (child, parent, column). */
function relations(tables: PgTable[]): Relation[] {
  return tables.flatMap((t) => {
    const cfg = getTableConfig(t);
    return cfg.foreignKeys.map((foreignKey) => {
      const ref = foreignKey.reference();
      const column = ref.columns[0];
      return {
        from: getTableName(ref.foreignTable),
        to: cfg.name,
        label: column?.name ?? "",
        optional: !column?.notNull,
      };
    });
  });
}

/** Renders a Mermaid erDiagram for the given tables. */
export function toMermaid(tables: PgTable[]): string {
  const relationships = relations(tables).map(
    (r) => `    ${r.from} ||--o{ ${r.to} : "${r.label}${r.optional ? " (optional)" : ""}"`,
  );
  return ["erDiagram", ...relationships, "", ...tables.map((table) => entity(table))].join("\n");
}
