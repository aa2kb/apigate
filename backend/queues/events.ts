import { defineQueue } from "void";

import { applyEvent } from "../worker/directory/events";
import type { GatewayEvent } from "../worker/directory/events";
import { directoryName } from "../worker/directory/snapshot";
import { tokenStub } from "../worker/gateway/token-stub";
import { readOnly } from "../worker/read-only";
import type { Bindings } from "../worker/types";
import { writeLog } from "../worker/write-log";

export const maxBatchSize = 10;
export const maxBatchTimeout = 2;
export const maxRetries = 5;
export const retryDelay = 20;

type Command = { kind: "publish" | "compare"; id: string };
export default defineQueue<GatewayEvent | Command>(async (batch, bindings) => {
  const env = bindings as unknown as Bindings;
  // Delivery is paused before the snapshot. Defer any in-flight batch
  // without acknowledging it or consuming the normal retry budget rapidly.
  if (readOnly(env)) {
    for (const message of batch.messages) message.retry({ delaySeconds: 300 });
    return;
  }
  await Promise.all(
    batch.messages.map(async (msg) => {
      try {
        const event = msg.body;
        if (
          (event.kind === "publish" || event.kind === "compare") &&
          /^[a-f0-9]{16}$/.test(event.id)
        ) {
          const result = await tokenStub(env, directoryName).publishDirectory(
            event.kind === "compare",
          );
          console.log(
            JSON.stringify({
              event: "gateway_directory",
              operation: event.kind,
              id: event.id,
              ...result,
            }),
          );
        } else if (event.kind === "activity") {
          await applyEvent(env, event);
        } else throw new Error("Invalid gateway event");
        msg.ack();
      } catch (error) {
        writeLog({ level: "error", operation: "gateway.event.retry", error, traceId: msg.id });
        msg.retry();
      }
    }),
  );
});
