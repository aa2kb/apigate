import { and, eq, ne } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { gateways } from "../../../db/schema";

/** True when another team already uses the slug. */
export async function slugTaken(db: Db, slug: string, exceptGatewayId?: string): Promise<boolean> {
  const where = exceptGatewayId
    ? and(eq(gateways.slug, slug), ne(gateways.id, exceptGatewayId))
    : eq(gateways.slug, slug);
  return Boolean(await db.query.gateways.findFirst({ where, columns: { id: true } }));
}
