import { env } from "cloudflare:workers";
import { and, eq, ne } from "drizzle-orm";
import type { Db } from "../../db/client";
import { gateways, teams } from "../../db/schema";
import { badRequest, conflict } from "../lib/errors";
import { normalizeSlug, randomSlug, slugProblem } from "../lib/slugs";
import { defaultGatewayId } from "../lib/ids";
import { now } from "../lib/time";

/** Additional labels belong to the operator of the DNS zone. */
function zoneProblem(slug: string) {
  const labels = ((env as { RESERVED_ZONE_LABELS?: string }).RESERVED_ZONE_LABELS ?? "").toLowerCase().split(/[\s,]+/);
  return labels.includes(slug) ? "This name is reserved" : slugProblem(slug);
}

export type SlugCheck = { slug: string; available: boolean; reason: string | null };

/** True when another team already uses the slug. */
async function slugTaken(db: Db, slug: string, exceptGatewayId?: string): Promise<boolean> {
  const where = exceptGatewayId ? and(eq(gateways.slug, slug), ne(gateways.id, exceptGatewayId)) : eq(gateways.slug, slug);
  return Boolean(await db.query.gateways.findFirst({ where, columns: { id: true } }));
}

/** Whether `value` can become this team's gateway domain label. */
export async function checkSlug(db: Db, value: string, teamId: string, gatewayId = defaultGatewayId(teamId)): Promise<SlugCheck> {
  const slug = normalizeSlug(value);
  const problem = zoneProblem(slug);
  if (problem) return { slug, available: false, reason: problem };
  if (await slugTaken(db, slug, gatewayId)) return { slug, available: false, reason: "Already taken" };
  return { slug, available: true, reason: null };
}

/** Changes the team domain label. The old domain stops working at once. */
export async function changeSlug(db: Db, teamId: string, value: string, gatewayId = defaultGatewayId(teamId)) {
  const check = await checkSlug(db, value, teamId, gatewayId);
  if (!check.available) throw check.reason === "Already taken" ? conflict("This team domain is already taken") : badRequest(check.reason ?? "Invalid team domain");
  if (gatewayId !== defaultGatewayId(teamId)) {
    const [row] = await db.update(gateways).set({ slug: check.slug }).where(and(eq(gateways.id, gatewayId), eq(gateways.teamId, teamId))).returning();
    return row;
  }
  const [row] = await db.update(teams).set({ slug: check.slug, updatedAt: now() }).where(eq(teams.id, teamId)).returning();
  return row;
}

/** A random label no other team uses (for new teams). */
export async function uniqueRandomSlug(db: Db): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const slug = randomSlug();
    if (zoneProblem(slug) === null && !(await slugTaken(db, slug))) return slug;
  }
  throw new Error("Couldn't pick a free team domain");
}

export function findTeamBySlug(db: Db, slug: string) {
  return db.query.teams.findFirst({ where: eq(teams.slug, slug), columns: { id: true } });
}
