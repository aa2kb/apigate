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
  data: z.looseObject({ id: clerkId }),
});
const limit = 256 * 1024;

async function cancelOversizedBody(
  reader: Pick<ReadableStreamDefaultReader<unknown>, "cancel">,
): Promise<void> {
  try {
    await reader.cancel();
  } catch (error) {
    logFailure({ operation: "clerk.webhook.cancel", fallback: undefined })(error);
  }
}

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
      void cancelOversizedBody(reader);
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

function matchesWebhookUrl(c: Context<AppEnv>): boolean {
  const url = new URL(c.req.url);
  return (
    url.protocol === "https:" &&
    url.origin === appOrigin(c.env) &&
    url.pathname === "/api/webhooks/clerk"
  );
}

function webhookCredentials(
  c: Context<AppEnv>,
): { signingSecret: string; instance: string; secret: string } | null {
  const {
    CLERK_WEBHOOK_SIGNING_SECRET: signingSecret,
    CLERK_INSTANCE_ID: instance,
    CLERK_SECRET_KEY: secret,
  } = c.env;

  if (!signingSecret || !instance || !secret) return null;
  return { signingSecret, instance, secret };
}

/** Verify a bounded Clerk webhook from our configured instance before syncing its user. */
export async function clerkWebhook(c: Context<AppEnv>): Promise<Response> {
  if (!matchesWebhookUrl(c)) return c.body(null, 404);
  c.header("Cache-Control", "no-store");
  const credentials = webhookCredentials(c);
  if (!credentials) return c.body(null, 503);
  const { signingSecret, instance, secret } = credentials;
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
    const result = await syncEvent(c.var.db, secret, {
      id: event.data.id,
      data: event.data,
      deleted: event.type === "user.deleted",
      timestamp: event.timestamp,
    });

    writeLog({ level: "log", result: { event: "Clerk webhook", type: event.type, id, result } });
    return c.json({ ok: true }, 200);
  } catch (error) {
    writeLog({ level: "error", operation: `clerk.webhook.${event.type}`, error, traceId: id });
    return c.body(null, 503);
  }
}
