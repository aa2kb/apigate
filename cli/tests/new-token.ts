import { readReply } from "../../backend/worker/test/read-reply";
import { replyShapes } from "../../backend/worker/test/reply-shapes";
import { request } from "../../backend/worker/test/request";

/** Creates a personal API token for a signed-in person, as the CLI uses it. */
export async function newToken(authorization: string): Promise<string> {
  const made = await request("/api/me/tokens", {
    as: authorization,
    json: { name: "cli" },
    method: "POST",
  });
  const { token } = await readReply(made, replyShapes.token);
  return token;
}
