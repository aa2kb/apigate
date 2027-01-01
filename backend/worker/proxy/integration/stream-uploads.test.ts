import { expect, it as bare, vi } from "vitest";

import { requirePresent } from "../../lib/require-present";
import { fakeProvider } from "../../test/fake-provider";
import { readChunk } from "../../test/read-chunk";
import { connected } from "./connected-proxy";
import { streamGate } from "./stream-gate";
import { viaProxy } from "./via-proxy";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

function uploadStream(): { slow: ReadableStream<Uint8Array>; finish: () => void } {
  const { gate, finish } = streamGate();
  const slow = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("part-1;"));
    },
    async pull(controller) {
      await gate;
      controller.enqueue(new TextEncoder().encode("part-2;"));
      controller.close();
    },
  });
  return { slow, finish };
}
it("streams chunked and large uploads and buffers small ones", async ({ upstream }) => {
  const ctx = await connected(upstream);
  const headers = {
    authorization: `Bearer ${ctx.key}`,
    "content-type": "application/octet-stream",
  };
  upstream.answer = () => new Response("ok"); // answers without reading the request body, so the test can read it

  // No content-length (chunked): the stream itself goes upstream, and its first chunk reaches the provider before the caller has finished sending.
  const { slow, finish } = uploadStream();
  const sending = viaProxy(`${ctx.router}/upload`, {
    host: ctx.host,
    method: "POST",
    headers,
    body: slow,
    duplex: "half",
  });
  await vi.waitFor(() => expect(upstream.sent).toHaveLength(1));
  expect(upstream.sent[0]?.body).toBeInstanceOf(ReadableStream);
  const reader = requirePresent(
    upstream.sent[0]?.request.body ?? undefined,
    "upload body",
  ).getReader(); // what the provider would read
  expect(await readChunk(reader)).toBe("part-1;"); // the caller has not finished sending
  finish();
  expect(await readChunk(reader)).toBe("part-2;");
  await reader.cancel();
  expect((await sending).status).toBe(200);

  // A body of known size up to 1 MiB is read whole first, so a provider 401 can be retried after a token refresh.
  upstream.sent.length = 0;
  await viaProxy(`${ctx.router}/upload`, {
    host: ctx.host,
    method: "POST",
    headers: { ...headers, "content-length": "5" },
    body: "hello",
  });
  expect(upstream.sent[0]?.body).toBeInstanceOf(ArrayBuffer);

  // Known size above 1 MiB: streamed straight through (not retryable).
  upstream.sent.length = 0;
  const big = new Uint8Array(1024 * 1024 + 1);
  await viaProxy(`${ctx.router}/upload`, {
    host: ctx.host,
    method: "POST",
    headers: { ...headers, "content-length": String(big.byteLength) },
    body: big,
  });
  expect(upstream.sent[0]?.body).toBeInstanceOf(ReadableStream);
});
