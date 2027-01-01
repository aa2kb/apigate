import { describe, expect, it } from "vitest";

import { observeBody } from "./observe-body";

const bytes = (...sizes: number[]): ReadableStream<Uint8Array> => {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const size = sizes[i++];
      if (size === undefined) {
        controller.close();
        return;
      }
      controller.enqueue(new Uint8Array(size));
    },
  });
};

describe("observeBody", () => {
  it("passes every chunk through and reports completed with the byte count", async () => {
    const seen: [string, number][] = [];
    const stream = observeBody(bytes(3, 5, 7), (outcome, length) => {
      seen.push([outcome, length]);
    });
    const reader = stream.getReader();
    const sizes: number[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      sizes.push(value.byteLength);
    }
    expect(sizes).toEqual([3, 5, 7]);
    expect(seen).toEqual([["completed", 15]]);
  });

  it("hands on the first chunk before the source has finished (no buffering)", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let ended = false;
    const source = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (ended) return;
        controller.enqueue(new Uint8Array(4));
        await gate;
        ended = true;
        controller.close();
      },
    });
    const seen: string[] = [];
    const reader = observeBody(source, (outcome) => {
      seen.push(outcome);
    }).getReader();
    const first = await reader.read(); // arrives while the source is still held open
    expect(first.value?.byteLength).toBe(4);
    expect(ended).toBe(false);
    expect(seen).toEqual([]);
    if (!release) throw new Error("Stream gate was not initialized");
    release();
    expect((await reader.read()).done).toBe(true);
    expect(seen).toEqual(["completed"]);
  });
});

describe("stream errors and cancellation", () => {
  it("reports failed when the source errors, and the caller sees the error", async () => {
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(2));
      },
      pull(controller) {
        controller.error(new Error("boom"));
      },
    });
    const seen: [string, number][] = [];
    const reader = observeBody(source, (outcome, length) => {
      seen.push([outcome, length]);
    }).getReader();
    await reader.read();
    await expect(reader.read()).rejects.toThrow("boom");
    expect(seen).toEqual([["failed", 2]]);
  });

  it("reports aborted when the caller cancels, and cancels the source", async () => {
    let sourceCancelled: unknown = null;
    const source = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(8));
      },
      cancel(reason) {
        sourceCancelled = reason;
      },
    });
    const seen: [string, number][] = [];
    const reader = observeBody(source, (outcome, length) => {
      seen.push([outcome, length]);
    }).getReader();
    await reader.read();
    await reader.cancel("client gone");
    expect(seen).toEqual([["aborted", 8]]);
    expect(sourceCancelled).toBe("client gone");
  });

  it("reports once, and a throwing log write does not reach the response", async () => {
    const reader = observeBody(bytes(1), () => {
      throw new Error("analytics down");
    }).getReader();
    await reader.read();
    expect((await reader.read()).done).toBe(true);
  });
});
