import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import * as schema from "../../db/schema.ts";
import { toMermaid } from "./mermaid.ts";
import { tablesOf } from "./tables-of.ts";
import { toMarkdown } from "./to-markdown.ts";

describe("database diagram", () => {
  const tables = tablesOf(schema);

  it("includes every table, key and relation", () => {
    const diagram = toMermaid(tables);
    expect(tables).toHaveLength(26);
    expect(diagram).toContain("    gateway_receipts {");
    expect(diagram).toContain('teams ||--o{ team_branding : "team_id"');
    expect(diagram).toContain('users ||--o{ gateways : "created_by (optional)"');
    expect(diagram).toContain('teams ||--o{ api_discovery : "team_id"');
    expect(diagram).toContain('gateways ||--o{ gateway_access : "gateway_id"');
    expect(diagram).toContain('gateways ||--o{ gateway_endpoints : "gateway_id"');
    expect(diagram).toContain("    users {");
    expect(diagram).toContain("text id PK");
    expect(diagram).toContain("text email UK");
    expect(diagram).toContain("text clerk_user_id UK");
    expect(diagram).toContain("text team_id PK, FK");
    expect(diagram).toContain('teams ||--o{ integrations : "team_id"');
    expect(diagram).toContain('integrations ||--o{ gateway_keys : "integration_id (optional)"');
    expect(diagram).toContain('teams ||--o{ team_domains : "team_id"');
  });

  it("docs/reference/database-schema.md is up to date (run pnpm run db:diagram)", () => {
    const file = readFileSync(
      path.resolve(import.meta.dirname, "../../../docs/reference/database-schema.md"),
      "utf8",
    );
    expect(file).toBe(toMarkdown(tables));
  });
});
