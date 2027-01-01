import { verifyWebhook } from "@clerk/backend/webhooks";
import type { Context } from "hono";
import { z } from "zod";

import { clerkId } from "../auth/clerk-profile";
import { requireBytes } from "../lib/require-bytes";
import { appOrigin } from "../lib/urls";
import { logFailure } from "../log-failure";
import { syncEvent } from "../services/clerk-users";
import type { AppEnv } from "../types";
import { writeLog } from "../write-log";

const envelope = z.object({
  type: z.enum(["user.created", "user.updated", "user.deleted"]),
  instance_id: z.string(),
  timestamp: z.number().int().positive(),
  data: z.object({ id: clerkId }).passthrough(),
});
const limit = 256 * 1024;

// Cap the actual bytes even when the sender omits Content-Length. Do not decode or parse the body here.
async function bounded(request: Request): Promise<Request<unknown, CfProperties> | null> {
  if (!request.body || Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const read: ReadableStreamReadResult<unknown> = await reader.read();
    if (read.done) break;
    const chunk = requireBytes(read.value);
    size += chunk.byteLength;
    if (size > limit) {
      void reader
        .cancel()
        .catch(logFailure({ operation: "clerk.webhook.cancel", fallback: undefined }));
      return null;
    }
    chunks.push(new Uint8Array(chunk));
  }
  return new Request(request.url, {
    headers: request.headers,
    method: "POST",
    body: new Blob(chunks),
  });
}

export async function clerkWebhook(c: Context<AppEnv>) {
  const url = new URL(c.req.url);
  if (
    url.protocol !== "https:" ||
    url.origin !== appOrigin(c.env) ||
    url.pathname !== "/api/webhooks/clerk"
  ) {
    return c.body(null, 404);
  }
  c.header("Cache-Control", "no-store");
  const {
    CLERK_WEBHOOK_SIGNING_SECRET: signingSecret,
    CLERK_INSTANCE_ID: instance,
    CLERK_SECRET_KEY: secret,
  } = c.env;
  if (!signingSecret || !instance || !secret) return c.body(null, 503);
  let event: z.infer<typeof envelope>;
  const id = c.req.header("svix-id");
  if (!id || !/^msg_[a-zA-Z0-9_-]{1,120}$/.test(id)) return c.body(null, 400);
  try {
    const req = await bounded(c.req.raw);
    if (!req) return c.body(null, 413);
    event = envelope.parse(await verifyWebhook(req, { signingSecret }));
    if (event.instance_id !== instance) return c.body(null, 400);
  } catch (error) {
    writeLog({ level: "warn", operation: "clerk.webhook.refused", error, traceId: id });
    return c.body(null, 400);
  }
  try {
    const result = await syncEvent(
      c.var.db,
      secret,
      event.data.id,
      event.data,
      event.type === "user.deleted",
      event.timestamp,
    );
    console.log("Clerk webhook", { type: event.type, id, result });
    return c.json({ ok: true }, 200);
  } catch (error) {
    writeLog({ level: "error", operation: `clerk.webhook.${event.type}`, error, traceId: id });
    return c.body(null, 503);
  }
}
