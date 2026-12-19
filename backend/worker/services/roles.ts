import type { TeamRole } from "../../db/schema";

const RANK: Record<TeamRole, number> = { member: 1, admin: 2, owner: 3 };

/** True when `role` is at least `min` (member < admin < owner). */
export function hasRole(role: TeamRole, min: TeamRole): boolean {
  return RANK[role] >= RANK[min];
}
