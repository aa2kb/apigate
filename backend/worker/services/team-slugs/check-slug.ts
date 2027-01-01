import type { Db } from "../../../db/client";
import { defaultGatewayId } from "../../lib/ids";
import { normalizeSlug } from "../../lib/slugs";
import { slugTaken } from "./slug-taken";
import { zoneProblemForGateway } from "./zone-problem-for-gateway";

export type SlugCheck = { slug: string; available: boolean; reason: string | null };

/** Whether `value` can become this team's gateway domain label. */
export async function checkSlug(
  db: Db,
  value: string,
  { teamId, gatewayId = defaultGatewayId(teamId) }: { teamId: string; gatewayId?: string },
): Promise<SlugCheck> {
  const slug = normalizeSlug(value);
  const problem = zoneProblemForGateway(slug);
  if (problem) return { slug, available: false, reason: problem };
  if (await slugTaken(db, slug, gatewayId)) {
    return { slug, available: false, reason: "Already taken" };
  }
  return { slug, available: true, reason: null };
}
