import type { PgTable } from "drizzle-orm/pg-core";

import { toMermaid } from "./mermaid.ts";

/** Full markdown document written to docs/reference/database-schema.md. */
export function toMarkdown(tables: PgTable[]): string {
  return `# Database schema

Generated from \`backend/db/schema.ts\` by \`pnpm run db:diagram\`. Do not edit by hand.
Clerk handles sign-in and sessions; users links each Clerk user (clerk_user_id) to our id. Teams, members and invitations are ours.

\`\`\`mermaid
${toMermaid(tables)}
\`\`\`
`;
}
