import type { Db } from "../../../db/client";
import { clerkProfile, readClerkUser } from "../../auth/clerk-directory";
import { findUserByClerkId } from "./find-user-by-clerk-id";
import { removeAccount } from "./remove-account";
import { syncAccount } from "./sync-account";

/** Apply one verified directory event. */
export async function syncEvent(
  db: Db,
  secret: string,
  {
    id,
    data,
    deleted,
    timestamp,
  }: { id: string; data: unknown; deleted: boolean; timestamp: number },
): Promise<"conflict" | "created" | "deleted" | "ignored" | "unknown" | "updated"> {
  if (deleted) {
    return db.transaction(async (tx) => {
      const result = await removeAccount(tx, id, timestamp);
      return result.status;
    });
  }
  const known = await findUserByClerkId(db, id);
  if (known?.deletedAt != null) return "ignored";
  const profile = known ? clerkProfile(data) : await readClerkUser(secret, id);
  if (!profile) return "unknown";
  if (profile.clerkUserId !== id) throw new Error("Unexpected Clerk id");
  const result = await db.transaction(async (tx) => syncAccount(tx, profile, "directory"));
  if (result.status === "conflict" && result.user?.clerkUserId) {
    throw new Error("Email unavailable");
  }
  return result.status;
}
