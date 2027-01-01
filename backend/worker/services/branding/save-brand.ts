import type { Db } from "../../../db/client";
import { teamBranding } from "../../../db/schema";
import { randomId } from "../../lib/ids";
import type { Brand } from "./palette";

/** Changes only supplied fields so concurrent logo and palette updates compose. */
export async function saveBrand(
  db: Db,
  teamId: string,
  patch: Partial<Omit<Brand, "teamId" | "publicId">>,
): Promise<Brand | undefined> {
  const [row] = await db
    .insert(teamBranding)
    .values({ teamId, publicId: randomId(32), ...patch })
    .onConflictDoUpdate({ target: teamBranding.teamId, set: patch })
    .returning();
  return row;
}
