import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "../../../db/client";
import { discovery } from "../../../db/schema";
import type { Decisions } from "../../../db/schema";
import { parseJson } from "../../lib/parse-json";
import { initialDecisions } from "./initial-decisions";

const reviewSchema = z.object({
  at: z.number().nullable(),
  status: z.string(),
  assigned: z.number(),
  reviewed: z.number(),
});

/** The switch and the last review. Endpoint decisions stay in Postgres: these two don't need them. */
export async function getGroupingSettings(
  db: Db,
  teamId: string,
): Promise<Pick<Decisions, "enabled" | "review">> {
  const [row] = await db
    .select({
      enabled: sql<boolean | null>`(${discovery.state}->>'enabled')::boolean`,
      review: sql<string>`${discovery.state}->>'review'`,
    })
    .from(discovery)
    .where(eq(discovery.teamId, teamId));
  if (row) {
    return { enabled: row.enabled === true, review: reviewSchema.parse(parseJson(row.review)) };
  }
  const { enabled, review } = initialDecisions();
  return { enabled, review };
}
