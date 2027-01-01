/** Writes docs/reference/database-schema.md from backend/db/schema.ts. */
import { writeFileSync } from "node:fs";
import path from "node:path";

import * as schema from "../../db/schema.ts";
import { tablesOf } from "./tables-of.ts";
import { toMarkdown } from "./to-markdown.ts";

const out = path.resolve(import.meta.dirname, "../../../docs/reference/database-schema.md");
writeFileSync(out, toMarkdown(tablesOf(schema)));
console.log(`Wrote ${path.relative(process.cwd(), out)}`);
