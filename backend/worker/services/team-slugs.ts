import { env } from "cloudflare:workers";
import { and, eq, ne, isNull, lte, or } from "drizzle-orm";

import type { Db } from "../../db/client";
import { gateways, teams } from "../../db/schema";
import { badRequest, conflict, notFound } from "../lib/errors";
import { defaultGatewayId } from "../lib/ids";
import { normalizeSlug, randomSlug, slugProblem } from "../lib/slugs";
import { DAY, now } from "../lib/time";

/** Additional labels belong to the operator of the DNS zone. */
function zoneProblem(slug: string): string | null {
  const labels = ((env as { RESERVED_ZONE_LABELS?: string }).RESERVED_ZONE_LABELS ?? "")
    .toLowerCase()
    .split(/[\s,]+/);
  return labels.includes(slug) ? "This name is reserved" : slugProblem(slug);
}

export type SlugCheck = { slug: string; available: boolean; reason: string | null };

/** True when another team already uses the slug. */
async function slugTaken(db: Db, slug: string, exceptGatewayId?: string): Promise<boolean> {
  const where = exceptGatewayId
    ? and(eq(gateways.slug, slug), ne(gateways.id, exceptGatewayId))
    : eq(gateways.slug, slug);
  return Boolean(await db.query.gateways.findFirst({ where, columns: { id: true } }));
}

/** Whether `value` can become this team's gateway domain label. */
export async function checkSlug(
  db: Db,
  value: string,
  teamId: string,
  gatewayId = defaultGatewayId(teamId),
): Promise<SlugCheck> {
  const slug = normalizeSlug(value);
  const problem = zoneProblem(slug);
  if (problem) return { slug, available: false, reason: problem };
  if (await slugTaken(db, slug, gatewayId)) {
    return { slug, available: false, reason: "Already taken" };
  }
  return { slug, available: true, reason: null };
}

/** Return the end of the cooldown when another change must wait. */
export function nextAllowedAt(changedAt: number | null, time = now()): number | null {
  return changedAt !== null && changedAt + DAY > time ? changedAt + DAY : null;
}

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
  const check = await checkSlug(db, slug, teamId, id);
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

/** A random label no other team uses (for new teams). */
export async function uniqueRandomSlug(db: Db): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const slug = randomSlug();
    if (zoneProblem(slug) === null && !(await slugTaken(db, slug))) return slug;
  }
  throw new Error("Couldn't pick a free team domain");
}

/** Locate a team by its default gateway label. */
export async function findTeamBySlug(db: Db, slug: string): Promise<{ id: string } | undefined> {
  return db.query.teams.findFirst({ where: eq(teams.slug, slug), columns: { id: true } });
}
