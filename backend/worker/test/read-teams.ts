import type { z } from "zod";

import { readReply } from "./read-reply";
import { replyShapes } from "./reply-shapes";
import { request } from "./request";

/** Reads the teams of a signed-in person through the API. */
export async function readTeams(
  authorization: string,
): Promise<z.output<typeof replyShapes.teams>> {
  return readReply(await request("/api/teams", { as: authorization }), replyShapes.teams);
}
