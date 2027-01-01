import type { HttpError } from "../../lib/errors";
import { conflict } from "../../lib/errors";
import type { ServiceTransaction } from "../service-transaction";
import { oneMember } from "./one-member";

/** Why a guarded write changed nothing: the row is gone, or the guard refused it. */
export async function refused(
  db: ServiceTransaction,
  { teamId, userId, byAdmin = false }: { teamId: string; userId: string; byAdmin?: boolean },
): Promise<HttpError> {
  const row = await db.query.teamMembers.findFirst({ where: oneMember(teamId, userId) });
  if (!row) return conflict("This person is no longer on the team");
  if (byAdmin && row.role === "owner") return conflict("Only owners can change another owner");
  return conflict("A team needs at least one owner");
}
