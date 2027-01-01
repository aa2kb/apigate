import { and, eq, ne, or, isNull, lte } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { gateways } from "../../../db/schema";
import { conflict, badRequest, notFound } from "../../lib/errors";
import { normalizeSlug } from "../../lib/slugs";
import { now, DAY } from "../../lib/time";
import type { SlugCheck } from "./check-slug";
import { checkSlug } from "./check-slug";
import { nextAllowedAt } from "./next-allowed-at";

type Gateway = typeof gateways.$inferSelect;

function requireAvailable(check: SlugCheck): void {
  if (!check.available) {
    throw check.reason === "Already taken"
      ? conflict("This team domain is already taken")
      : badRequest(check.reason ?? "Invalid team domain");
  }
}

/** A single conditional write arbitrates concurrent changes, including the default
 * gateway. The database mirrors its slug to teams in that same transaction. */
export async function changeSlug(
  db: Db,
  gateway: Gateway,
  value: string,
): Promise<{ changed: boolean; retryAt: number | null }> {
  const { teamId, id } = gateway;
  const slug = normalizeSlug(value);
  if (slug === gateway.slug) return { changed: false, retryAt: null };
  const wait = nextAllowedAt(gateway.slugChangedAt);
  if (wait !== null) return { changed: false, retryAt: wait };
  const check = await checkSlug(db, slug, { teamId, gatewayId: id });
  requireAvailable(check);
  const owned = and(eq(gateways.id, id), eq(gateways.teamId, teamId));
  const time = now();
  try {
    const [updated] = await db
      .update(gateways)
      .set({ slug, slugChangedAt: time })
      .where(
        and(
          owned,
          ne(gateways.slug, slug),
          or(isNull(gateways.slugChangedAt), lte(gateways.slugChangedAt, time - DAY)),
        ),
      )
      .returning({ id: gateways.id });
    if (updated) return { changed: true, retryAt: null };
  } catch (error) {
    if (
      /duplicate key.*(gateways|teams)_slug/i.test(
        String(error instanceof Error ? (error.cause ?? error) : error),
      )
    ) {
      throw conflict("This team domain is already taken");
    }
    throw error;
  }
  const current = await db.query.gateways.findFirst({ where: owned });
  if (!current) throw notFound("Gateway");
  return {
    changed: false,
    retryAt: current.slug === slug ? null : nextAllowedAt(current.slugChangedAt),
  };
}
