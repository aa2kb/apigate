import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it as bare, vi } from "vitest";

import { requirePresent } from "../../lib/require-present";
import { fakeProvider } from "../../test/fake-provider";
import { readChunk } from "../../test/read-chunk";
import { connected } from "./connected-proxy";
import { published } from "./published-gateway";
import { streamGate } from "./stream-gate";
import { proxyApp } from "./via-proxy";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

/** Response settings of a stream of events. */
const EVENT_STREAM = { headers: { "content-type": "text/event-stream" } };

// Streaming in both directions (docs/streaming.md). The provider's answer goes to the caller as it arrives, and the
// analytics data point is written when the body ends, never in front of it.
type Analytics = { bindings: Cloudflare.Env; points: AnalyticsEngineDataPoint[] };
function withAnalytics(): Analytics {
  const points: AnalyticsEngineDataPoint[] = [];
  const writeDataPoint = (point: AnalyticsEngineDataPoint): void => {
    points.push(point);
  };
  const bindings = Object.defineProperty({ ...env }, "GATEWAY_ANALYTICS", {
    value: { writeDataPoint },
    enumerable: true,
  });
  return { bindings, points };
}
async function through(
  proxyEnv: Analytics,
  path: string,
  init: RequestInit & { host: string },
): Promise<{ res: Response; settled: () => ReturnType<typeof waitOnExecutionContext> }> {
  const ctx = createExecutionContext();
  const res = await proxyApp.fetch(
    new Request(`http://${init.host}:5188${path}`, init),
    (await published(proxyEnv.bindings)).bindings,
    ctx,
  );
  return { res, settled: () => waitOnExecutionContext(ctx) };
}

/** A provider answer that sends `first`, then holds the stream open until `finish()` is called. */
function heldOpen(): {
  body: ReadableStream<Uint8Array>;
  finish: () => void;
  sent: { second: boolean };
} {
  const { gate, finish } = streamGate();
  const sent = { second: false };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("first;"));
    },
    async pull(controller) {
      if (sent.second) {
        controller.close();
        return;
      }
      await gate;
      sent.second = true;
      controller.enqueue(new TextEncoder().encode("second;"));
    },
  });
  return { body, finish, sent };
}

describe("streamed responses", () => {
  it("passes chunks on at once and logs when the body has ended", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const held = heldOpen();
    upstream.answer = () => new Response(held.body, EVENT_STREAM);
    const proxyEnv = withAnalytics();
    const { res, settled } = await through(proxyEnv, `${ctx.router}/events`, {
      host: ctx.host,
      headers: { authorization: `Bearer ${ctx.key}` },
    });
    expect(res.status).toBe(200);
    const reader = requirePresent(res.body ?? undefined, "response body").getReader();
    const first = await readChunk(reader); // the provider has not finished: this must not wait for it
    expect(first).toBe("first;");
    expect(held.sent.second).toBe(false);
    expect(proxyEnv.points).toHaveLength(0); // nothing logged while the body is open

    held.finish();
    expect(await readChunk(reader)).toBe("second;");
    expect((await reader.read()).done).toBe(true);
    await settled();
    const points = proxyEnv.points;
    expect(points).toHaveLength(1);
    const point = requirePresent(points[0], "completed data point");
    expect(point.blobs?.[8]).toBe("completed");
    expect(point.doubles?.slice(1, 3)).toEqual([200, 13]); // status, bytes
    expect(point.doubles?.[3]).toBeGreaterThanOrEqual(point.doubles?.[0] ?? 0); // total >= time to headers
  });
});

describe("aborted streams", () => {
  it("logs an aborted response and stops the provider's stream", async ({ upstream }) => {
    const ctx = await connected(upstream);
    let cancelled = false;
    upstream.answer = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            controller.enqueue(new Uint8Array(100));
          },
          cancel() {
            cancelled = true;
          },
        }),
      );
    const proxyEnv = withAnalytics();
    const { res, settled } = await through(proxyEnv, `${ctx.router}/big`, {
      host: ctx.host,
      headers: { authorization: `Bearer ${ctx.key}` },
    });
    const reader = requirePresent(res.body ?? undefined, "response body").getReader();
    await reader.read();
    await reader.cancel("caller left");
    await settled();
    expect(cancelled).toBe(true);
    const points = proxyEnv.points;
    expect(points).toHaveLength(1);
    expect(points[0]?.blobs?.[8]).toBe("aborted");
  });
});

describe("provider failures", () => {
  it("logs a failed response when the provider's stream errors", async ({ upstream }) => {
    const ctx = await connected(upstream);
    upstream.answer = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(10));
          },
          pull(controller) {
            controller.error(new Error("provider connection lost"));
          },
        }),
      );
    const proxyEnv = withAnalytics();
    const { res, settled } = await through(proxyEnv, `${ctx.router}/big`, {
      host: ctx.host,
      headers: { authorization: `Bearer ${ctx.key}` },
    });
    const reader = requirePresent(res.body ?? undefined, "response body").getReader();
    await reader.read();
    await expect(reader.read()).rejects.toThrow("provider connection lost");
    await settled();
    const points = proxyEnv.points;
    expect(points).toHaveLength(1);
    expect(points[0]?.blobs?.[8]).toBe("failed");
    expect(points[0]?.doubles?.[2]).toBe(10);
  });
});

describe("bodyless responses", () => {
  it("logs bodyless and gateway-made answers at once, as completed", async ({ upstream }) => {
    const ctx = await connected(upstream);
    upstream.answer = () => new Response(null, { status: 204 });
    const proxyEnv = withAnalytics();
    const { res, settled } = await through(proxyEnv, `${ctx.router}/none`, {
      host: ctx.host,
      headers: { authorization: `Bearer ${ctx.key}` },
    });
    expect(res.status).toBe(204);
    await settled();
    const refused = await through(proxyEnv, `${ctx.router}/none`, {
      host: ctx.host,
      headers: { authorization: "Bearer sgw_wrong" },
    });
    expect(refused.res.status).toBe(401);
    await refused.res.arrayBuffer();
    await refused.settled();
    expect(proxyEnv.points.map((p) => [p.blobs?.[3], p.blobs?.[8]])).toEqual([
      ["204", "completed"],
      ["401", "completed"],
    ]);
  });
});
