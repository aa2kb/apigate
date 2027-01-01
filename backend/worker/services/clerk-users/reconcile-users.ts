import { and, isNotNull, isNull } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { users } from "../../../db/schema";
import { readDirectory, readClerkUser } from "../../auth/clerk-directory";
import { now } from "../../lib/time";
import { writeLog } from "../../write-log";
import { removeAccount } from "./remove-account";
import { syncAccount } from "./sync-account";

/** Compare directory accounts before applying changes in a single transaction. */
export async function reconcileUsers(
  db: Db,
  secret: string,
  instance: string,
): Promise<"stopped" | "complete"> {
  const started = now();
  const local = await db
    .select({ id: users.clerkUserId })
    .from(users)
    .where(and(isNotNull(users.clerkUserId), isNull(users.deletedAt)));
  const profiles = await readDirectory(secret, instance);
  const missing: string[] = [];
  for (const { id } of local) {
    if (!id || profiles.has(id)) continue;
    if (await readClerkUser(secret, id)) throw new Error("Incomplete directory");
    missing.push(id);
  }
  if (missing.length > Math.max(1, Math.floor(local.length / 10))) {
    writeLog({
      level: "warn",
      operation: "clerk.reconciliation.stopped",
      missing: missing.length,
      total: local.length,
    });
    return "stopped";
  }
  // Resolve removals before email reuse. Validate the entire scan before changing any row.
  await db.transaction(async (tx) => {
    for (const id of missing.toSorted()) await removeAccount(tx, id, started);
    for (const profile of [...profiles.values()].toSorted((left, right) =>
      left.clerkUserId.localeCompare(right.clerkUserId),
    )) {
      await syncAccount(tx, profile, "directory");
    }
  });
  writeLog({
    level: "log",
    result: {
      operation: "clerk.reconciliation.complete",
      checked: profiles.size,
      missing: missing.length,
    },
  });
  return "complete";
}
