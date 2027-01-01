import type { TeamDomain } from "../../../db/schema";
import { DAY, now } from "../../lib/time";

/** Domains still pending after this long are removed from Cloudflare and marked failed. */
export const PENDING_TTL = 7 * DAY;

/** True when a pending domain is older than PENDING_TTL. */
export function isStale(domain: TeamDomain, at = now()): boolean {
  return domain.status === "pending" && domain.createdAt < at - PENDING_TTL;
}
