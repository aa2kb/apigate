import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { users } from "../../../db/schema";
import { now } from "../../lib/time";

/** Save the new URL or remove the stored user image. */
export async function setImage(db: Db, userId: string, imageUrl: string | null): Promise<void> {
  await db
    .update(users)
    .set({ imageUrl, updatedAt: new Date(now()) })
    .where(eq(users.id, userId));
}
