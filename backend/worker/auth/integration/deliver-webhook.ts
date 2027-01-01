import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";

import { forwardToExistingApp } from "../../bridge";

export const instance = "ins_test";
const origin = "https://app.example.test";
const bytes = crypto.getRandomValues(new Uint8Array(32));
const base64 = (b: Uint8Array): string => btoa(String.fromCodePoint(...b));
const signingSecret = `whsec_${base64(bytes)}`;
const encoder = new TextEncoder();
/** Submit a signed directory webhook to the bridge and flush its scheduled work. */
export async function deliverWebhook(
  data: { id: string } & Record<string, unknown>,
  type = "user.updated",
  options: {
    timestamp?: number;
    age?: number;
    tamper?: boolean;
    wrong?: boolean;
    secret?: string;
    pause?: boolean;
    size?: number;
  } = {},
): Promise<number | undefined> {
  const id = `msg_${crypto.randomUUID()}`;
  const time = Math.floor(Date.now() / 1000) - (options.age ?? 0);
  const body = JSON.stringify({
    type,
    instance_id: options.wrong ? "ins_other" : instance,
    timestamp: options.timestamp ?? Date.now(),
    data,
    padding: " ".repeat(options.size ?? 0),
  });
  const signature = await signPayload(`${id}.${time}.${body}`);
  const ctx = createExecutionContext();
  const response = await forwardToExistingApp(
    new Request(`${origin}/api/webhooks/clerk`, {
      method: "POST",
      headers: {
        "svix-id": id,
        "svix-timestamp": String(time),
        "svix-signature": signature,
      },
      body: options.tamper ? `${body} ` : body,
    }),
    {
      ...env,
      APP_URL: origin,
      CLERK_WEBHOOK_SIGNING_SECRET: options.secret ?? signingSecret,
      CLERK_INSTANCE_ID: instance,
      CLERK_SECRET_KEY: "test-only",
      APIGATE_READ_ONLY: String(Boolean(options.pause)),
    },
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response?.status;
}

async function signPayload(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `v1,${base64(new Uint8Array(mac))}`;
}
