import { eq } from "drizzle-orm";

import type { Db } from "../../../db/client";
import { connectionTokens, connections } from "../../../db/schema";
import type { Connection } from "../../../db/schema";
import { badRequest, notFound } from "../../lib/errors";
import { isStaticProvider, staticProblem } from "../../providers/static";
import type { EncryptedStore } from "../encrypted-store";
import { checkHostMove } from "./check-host-move";
import { checkPatch } from "./check-patch";
import type { ConnectionPatch } from "./check-patch";
import { isComplete } from "./is-complete";
import { patchedConnection } from "./patched-connection";
import { requireProvider } from "./require-provider";

const CREDENTIAL_KEYS = ["clientId", "clientSecret", "providerConfig"] as const;

async function writeConnection(db: Db, next: Connection): Promise<Connection> {
  const [saved] = await db
    .update(connections)
    .set(next)
    .where(eq(connections.id, next.id))
    .returning();
  if (!saved) throw notFound("Connection");
  return saved;
}

/** Static credentials have no sign-in: rotating the secret keeps the connection working, and an incomplete one can't be saved. */
async function saveStatic(db: Db, next: Connection): Promise<Connection> {
  const problem = staticProblem(next);
  if (problem) throw badRequest(problem);
  return writeConnection(db, {
    ...next,
    status: "connected",
    connectedAt: next.connectedAt ?? next.updatedAt,
  });
}

/** New credentials end the sign-in that belonged to the old ones. */
function endsSignIn(current: Connection, patch: ConnectionPatch): boolean {
  const wasConnected = current.status === "connected" || current.status === "needs_reconnect";
  return wasConnected && CREDENTIAL_KEYS.some((key) => patch[key] !== undefined);
}

/** A connection is a draft until every field is filled in. */
function completeStatus(next: Connection): Connection["status"] {
  if (!isComplete(next)) return "draft";
  return next.status === "draft" ? "ready" : next.status;
}

/**
 * Applies a patch. Changing credentials or API settings disconnects (tokens are deleted), because tokens belong to one client and one API.
 * A change of destination without a new client secret removes the saved one, so an admin can't have it sent to a server of their choice.
 * The allowed host can't move away from endpoints that still use the connection.
 */
export async function updateConnection(
  { db, cipher }: EncryptedStore,
  current: Connection,
  patch: ConnectionPatch,
): Promise<{ connection: Connection; disconnected: boolean }> {
  const isStatic = isStaticProvider(current.provider);
  if (!isStatic) requireProvider(current.provider);
  checkPatch(patch);
  if (patch.providerConfig !== undefined) await checkHostMove(db, current, patch.providerConfig);
  const next = await patchedConnection(current, patch, cipher);
  if (isStatic) return { connection: await saveStatic(db, next), disconnected: false };
  const disconnected = endsSignIn(current, patch);
  if (disconnected) {
    await db.delete(connectionTokens).where(eq(connectionTokens.connectionId, current.id));
  }
  const status = completeStatus({ ...next, status: disconnected ? "ready" : next.status });
  return { connection: await writeConnection(db, { ...next, status }), disconnected };
}
