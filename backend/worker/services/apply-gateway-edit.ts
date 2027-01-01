import { transaction } from "../../db/client";
import type { Db } from "../../db/client";
import { badRequest, conflict } from "../lib/errors";

type Item = PromiseLike<unknown>;
export type Batch = [Item, ...Item[]];

/** Commit a gateway edit and translate known database constraints into API errors. */
export async function applyGatewayEdit(db: Db, changes: (tx: Db) => Batch): Promise<void> {
  try {
    await transaction(db, changes);
  } catch (error) {
    const message = String(error instanceof Error ? (error.cause ?? error) : error);
    if (message.includes("Gateway route conflict")) {
      throw conflict("Two endpoints would use the same method and path on this gateway.");
    }
    if (/Invalid gateway assignment|foreign key/i.test(message)) {
      throw badRequest("Select resources in this team.");
    }
    if (/duplicate key/i.test(message)) throw conflict("Choose a unique gateway name or address.");
    throw error;
  }
}
