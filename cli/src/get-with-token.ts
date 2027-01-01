import type { Context } from "./context.ts";
import { replyError } from "./reply-error.ts";

/** Reads one API path with a token and returns its JSON. */
export async function getWithToken(
  { base, io }: Context,
  path: string,
  token: string,
): Promise<unknown> {
  const response = await io.fetch(`${base}${path}`, {
    headers: { authorization: `Bearer ${token}` },
    redirect: "error",
  });
  if (!response.ok) throw await replyError(response);
  return response.json();
}
