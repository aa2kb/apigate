import type { Connection } from "../../../db/schema";
import { badRequest } from "../../lib/errors";

/** A connection that is newly attached to an endpoint must be signed in. */
export function checkConnected(connection: Connection): void {
  if (connection.status !== "connected") {
    throw badRequest(
      "Choose a connected connection allowed for this destination. Authorize an OAuth connection first.",
    );
  }
}
