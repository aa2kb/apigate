import { requireBytes } from "../lib/require-bytes";
import { logFailure } from "../log-failure";
import { writeLog } from "../write-log";
import type { ResponseOutcome } from "./request-log";

/**
 * Passes a response body through to the caller unchanged, one chunk at a time and only when the caller asks for the next
 * one (no read-ahead, no buffering, no tee/clone), and reports once how it ended: "completed" (the provider's stream
 * ended), "failed" (the provider's stream errored) or "aborted" (the caller went away first), with the bytes sent.
 * `done` runs inside the stream callbacks, after the last chunk has been handed on, so it never delays a chunk.
 */
export function observeBody(
  body: ReadableStream<unknown>,
  done: (outcome: ResponseOutcome, bytes: number) => void,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let bytes = 0;
  let finished = false;
  const finish = (outcome: ResponseOutcome): void => {
    if (finished) return;
    finished = true;
    try {
      done(outcome, bytes);
    } catch (error) {
      // A failed log write must never touch the response.
      writeLog({ level: "error", operation: "gateway.request_log", error });
    }
  };
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        let chunk: Uint8Array | null;
        try {
          const read = await reader.read();
          chunk = read.done ? null : requireBytes(read.value);
        } catch (error) {
          finish("failed");
          controller.error(error);
          return;
        }
        if (chunk === null) {
          controller.close();
          finish("completed");
          return;
        }
        bytes += chunk.byteLength;
        controller.enqueue(chunk);
      },
      async cancel(reason) {
        finish("aborted");
        await reader
          .cancel(reason)
          .catch(logFailure({ operation: "gateway.body.cancel", fallback: undefined }));
      },
    },
    { highWaterMark: 0 },
  );
}
