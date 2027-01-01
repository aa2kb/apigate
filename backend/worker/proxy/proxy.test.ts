import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it as bare, vi } from "vitest";

import type { GatewayEvent } from "../directory/activity";
import { applyEvent } from "../directory/apply-event";
import { projections } from "../directory/projections";
import { sealSnapshot } from "../directory/seal-snapshot";
import { directoryKey } from "../directory/snapshot";
import { ErrorSchema } from "../schemas";
import { TeamDomainsSchema } from "../schemas-domains";
import { connectedEndpoint, createKey } from "../test/endpoint";
import { fakeProvider } from "../test/fake-provider";
import type { TestProvider } from "../test/fake-provider";
import { query } from "../test/postgres";
import { readChunk } from "../test/read-chunk";
import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import { uniqueEmail } from "../test/unique-email";
import type { Bindings } from "../types";
import { createProxyApp } from "./app";

const backend = env as unknown as Bindings;

async function published(base = env) {
  const rows = new Map<string, string>();
  for (const [address, row] of (await projections(backend)).records) {
    rows.set(address, await sealSnapshot(backend, address, row));
  }
  const get = vi.fn(async (k: string) => rows.get(k) ?? null);
  const send = vi.fn((event: GatewayEvent) => applyEvent(backend, event));
  const bindings = Object.create(base, {
    HYPERDRIVE: {
      get() {
        throw new Error("The Proxy cannot reach Postgres");
      },
    },
    GATEWAY_KV: { value: { get } },
    GATEWAY_EVENTS: { value: { send } },
  }) as typeof env;
  return { bindings, rows, get, send };
}

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

/** Response settings of a stream of events. */
const EVENT_STREAM = { headers: { "content-type": "text/event-stream" } };

// The proxy Worker (docs/proxy-worker.md) must answer exactly like the main app on everything the router serves.
// Each case sends the same request to both and compares status, the headers that matter, and the body.

const errorCode = async (res: Response): Promise<string> =>
  (await readReply(res, ErrorSchema)).error.code;
const proxyApp = createProxyApp();

/** Sends a request to the proxy Worker's app the way the runtime does, and waits for background work. */
async function viaProxy(path: string, init?: RequestInit & { host?: string }): Promise<Response> {
  const origin = init?.host ? `http://${init.host}:5188` : "http://127.0.0.1:5188";
  const ctx = createExecutionContext();
  const { bindings } = await published();
  const res = await proxyApp.fetch(new Request(`${origin}${path}`, init), bindings, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

async function connected(upstream: TestProvider) {
  const ctx = await connectedEndpoint(uniqueEmail("proxy"));
  const { key } = await createKey(ctx, ctx.integration.id);
  const domains = await request(`/api/teams/${ctx.team.id}/domains`, { as: ctx.owner.as });
  const { slug } = await readReply(domains, TeamDomainsSchema);
  upstream.state.calls.length = 0;
  return {
    ...ctx,
    key,
    host: `${slug}.localhost`,
    router: `/${ctx.integration.id}/api/router`,
    legacy: `/${ctx.team.id}/${ctx.integration.id}/api/router`,
  };
}

const apiCalls = (upstream: TestProvider) =>
  upstream.state.calls.filter((c) => c.url.startsWith("https://api.acme.test"));
type RequestRecord = TestProvider["state"]["calls"][number];

/** The API calls without their bodies. */
const requestHeads = (upstream: TestProvider): Omit<RequestRecord, "body">[] =>
  apiCalls(upstream).map(({ method, url, headers }) => ({ method, url, headers }));

/** The observable parts of an answer. */
async function shape(res: Response) {
  return {
    status: res.status,
    contentType: res.headers.get("content-type"),
    upstream: res.headers.get("x-upstream"),
    hasRequestId: Boolean(res.headers.get("x-gateway-request-id")),
    body: await res.text(),
  };
}

describe("proxy Worker app", () => {
  it("answers and calls the provider like the main app on a team domain", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const init = {
      host: ctx.host,
      headers: { authorization: `Bearer ${ctx.key}`, "x-custom": "kept" },
    };
    const main = await request(`${ctx.router}/items?limit=2`, init);
    const mainCalls = requestHeads(upstream);
    upstream.state.calls.length = 0;
    const proxy = await viaProxy(`${ctx.router}/items?limit=2`, init);
    const proxyCalls = requestHeads(upstream);

    expect(main.status).toBe(200);
    expect(await shape(proxy)).toEqual(await shape(main));
    expect(proxyCalls).toEqual(mainCalls);
    expect(proxyCalls[0]!.headers["x-custom"]).toBe("kept");
  });

  it("takes the key from x-gateway-key and forwards a POST body", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const init = {
      method: "POST",
      host: ctx.host,
      body: JSON.stringify({ a: 1 }),
      headers: {
        "x-gateway-key": ctx.key,
        "content-type": "application/json",
        "content-length": "7",
      },
    };
    const main = await shape(await request(`${ctx.router}/items`, init));
    const proxy = await shape(await viaProxy(`${ctx.router}/items`, init));
    expect(proxy).toEqual(main);
    expect(apiCalls(upstream).map((c) => c.body)).toEqual([`{"a":1}`, `{"a":1}`]);
  });

  it("serves the old path form on an app host", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const init = { headers: { authorization: `Bearer ${ctx.key}` } };
    const main = await shape(await request(`${ctx.legacy}/me`, init));
    const proxy = await shape(await viaProxy(`${ctx.legacy}/me`, init));
    expect(main.status).toBe(200);
    expect(proxy).toEqual(main);
  });

  it("answers the same errors as the main app", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const other = await connected(upstream);
    const cases: [string, RequestInit & { host?: string }][] = [
      [`${ctx.router}/me`, { host: ctx.host }],
      [`${ctx.router}/me`, { host: ctx.host, headers: { authorization: "Bearer sgw_nope" } }],
      [`${ctx.router}/me`, { host: ctx.host, headers: { authorization: `Bearer ${other.key}` } }],
      [
        `${ctx.router}/me`,
        { host: "nobody-here.localhost", headers: { authorization: `Bearer ${ctx.key}` } },
      ],
      ["/", { host: ctx.host }],
      ["/api/me", { host: ctx.host }],
      [`${ctx.legacy}/me`, { host: ctx.host, headers: { authorization: `Bearer ${ctx.key}` } }],
    ];
    for (const [path, init] of cases) {
      const main = await shape(await request(path, init));
      const proxy = await shape(await viaProxy(path, init));
      expect(proxy, path).toEqual(main);
      expect(main.status, path).toBeGreaterThanOrEqual(401);
    }
    upstream.answer = () => {
      throw new TypeError("network down");
    };
    const init = { host: ctx.host, headers: { authorization: `Bearer ${ctx.key}` } };
    const main = await request(`${ctx.router}/items`, init);
    const proxy = await viaProxy(`${ctx.router}/items`, init);
    expect(proxy.status).toBe(main.status);
    expect(await errorCode(proxy)).toBe(await errorCode(main));
    expect(main.status).toBe(502);
  });

  it("refreshes the token through the shared object after a 401", async ({ upstream }) => {
    const ctx = await connected(upstream);
    upstream.state.validAccess.clear();
    const res = await viaProxy(`${ctx.router}/items`, {
      host: ctx.host,
      headers: { authorization: `Bearer ${ctx.key}` },
    });
    expect(res.status).toBe(200);
    expect(upstream.state.refreshCalls).toBe(1);
  });

  it("records last-used like the main app", async ({ upstream }) => {
    const ctx = await connected(upstream);
    await query("update integrations set last_used_at = null where id = $1", [ctx.integration.id]);
    await viaProxy(`${ctx.router}/items`, {
      host: ctx.host,
      headers: { authorization: `Bearer ${ctx.key}` },
    });
    const row = await query<{ at: number | null }>(
      "select last_used_at::float8 as at from integrations where id = $1",
      [ctx.integration.id],
    );
    expect(row?.at).toBeTruthy();
  });
});

// Streaming in both directions (docs/streaming.md). The provider's answer goes to the caller as it arrives, and the
// analytics data point is written when the body ends, never in front of it.
describe("streaming", () => {
  const dataPoints = (proxyEnv: typeof env): AnalyticsEngineDataPoint[] =>
    (proxyEnv.GATEWAY_ANALYTICS.writeDataPoint as ReturnType<typeof vi.fn>).mock.calls.map(
      (c) => c[0] as AnalyticsEngineDataPoint,
    );
  const withAnalytics = (): Cloudflare.Env => {
    const writeDataPoint = vi.fn();
    return Object.assign(Object.create(env), {
      GATEWAY_ANALYTICS: { writeDataPoint },
    }) as typeof env;
  };
  async function through(proxyEnv: typeof env, path: string, init: RequestInit & { host: string }) {
    const ctx = createExecutionContext();
    const res = await proxyApp.fetch(
      new Request(`http://${init.host}:5188${path}`, init),
      (await published(proxyEnv)).bindings,
      ctx,
    );
    return { res, settled: () => waitOnExecutionContext(ctx) };
  }

  /** A provider answer that sends `first`, then holds the stream open until `finish()` is called. */
  function heldOpen() {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => (finish = resolve));
    const sent = { second: false };
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("first;"));
      },
      async pull(controller) {
        if (sent.second) return void controller.close();
        await gate;
        sent.second = true;
        controller.enqueue(new TextEncoder().encode("second;"));
      },
    });
    return { body, finish, sent };
  }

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
    const reader = res.body!.getReader();
    const first = await readChunk(reader); // the provider has not finished: this must not wait for it
    expect(first).toBe("first;");
    expect(held.sent.second).toBe(false);
    expect(dataPoints(proxyEnv)).toHaveLength(0); // nothing logged while the body is open

    held.finish();
    expect(await readChunk(reader)).toBe("second;");
    expect((await reader.read()).done).toBe(true);
    await settled();
    const points = dataPoints(proxyEnv);
    expect(points).toHaveLength(1);
    expect(points[0]!.blobs?.[8]).toBe("completed");
    expect(points[0]!.doubles?.slice(1, 3)).toEqual([200, 13]); // status, bytes
    expect(points[0]!.doubles?.[3]).toBeGreaterThanOrEqual(points[0]!.doubles?.[0] ?? 0); // total >= time to headers
  });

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
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel("caller left");
    await settled();
    expect(cancelled).toBe(true);
    const points = dataPoints(proxyEnv);
    expect(points).toHaveLength(1);
    expect(points[0]!.blobs?.[8]).toBe("aborted");
  });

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
    const reader = res.body!.getReader();
    await reader.read();
    await expect(reader.read()).rejects.toThrow("provider connection lost");
    await settled();
    const points = dataPoints(proxyEnv);
    expect(points).toHaveLength(1);
    expect(points[0]!.blobs?.[8]).toBe("failed");
    expect(points[0]!.doubles?.[2]).toBe(10);
  });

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
    expect(dataPoints(proxyEnv).map((p) => [p.blobs?.[3], p.blobs?.[8]])).toEqual([
      ["204", "completed"],
      ["401", "completed"],
    ]);
  });

  it("streams chunked and large uploads and buffers small ones", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const headers = {
      authorization: `Bearer ${ctx.key}`,
      "content-type": "application/octet-stream",
    };
    upstream.answer = () => new Response("ok"); // answers without reading the request body, so the test can read it

    // No content-length (chunked): the stream itself goes upstream, and its first chunk reaches the provider before the caller has finished sending.
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => (finish = resolve));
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
    const sending = viaProxy(`${ctx.router}/upload`, {
      host: ctx.host,
      method: "POST",
      headers,
      body: slow,
      duplex: "half",
    } as RequestInit & { host: string });
    await vi.waitFor(() => expect(upstream.sent).toHaveLength(1));
    expect(upstream.sent[0]!.body).toBeInstanceOf(ReadableStream);
    const reader = upstream.sent[0]!.request.body!.getReader(); // what the provider would read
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
    expect(upstream.sent[0]!.body).toBeInstanceOf(ArrayBuffer);

    // Known size above 1 MiB: streamed straight through (not retryable).
    upstream.sent.length = 0;
    const big = new Uint8Array(1024 * 1024 + 1);
    await viaProxy(`${ctx.router}/upload`, {
      host: ctx.host,
      method: "POST",
      headers: { ...headers, "content-length": String(big.byteLength) },
      body: big,
    });
    expect(upstream.sent[0]!.body).toBeInstanceOf(ReadableStream);
  });
});

describe("isolated gateway", () => {
  it("forwards from a published entry alone and sends a sealed event", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const { bindings, get, send } = await published();
    const getAccessToken = vi.fn(() => {
      throw new Error("Backend unavailable");
    });
    Object.defineProperty(bindings, "INTEGRATION_TOKEN", {
      value: { idFromName: String, get: () => ({ getAccessToken }) },
    });
    const exec = createExecutionContext();
    const request = new Request(`https://${ctx.host}${ctx.router}/items`, {
      method: "POST",
      headers: { authorization: `Bearer ${ctx.key}` },
      body: "private-test-body",
    });
    const res = await proxyApp.fetch(request, bindings, exec);
    expect(res.status).toBe(200);
    await res.text();
    await waitOnExecutionContext(exec);
    expect(get).toHaveBeenCalledTimes(1);
    expect(getAccessToken).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
    const event = send.mock.calls[0]![0];
    expect(event.id).toBe(res.headers.get("x-gateway-request-id"));
    expect(Object.keys(event).sort()).toEqual(["data", "id", "kind"]);
    expect(JSON.stringify(event)).not.toContain(ctx.key);
    expect(JSON.stringify(event)).not.toContain("private-test-body");
  });

  it("asks the Backend once on a miss and refuses a bad entry", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const { bindings, rows, get } = await published();
    const key = await directoryKey(ctx.host);
    const original = rows.get(key)!;
    const resolveGateway = vi.fn(
      async (address: string): Promise<string | null> => rows.get(address) ?? null,
    );
    Object.defineProperty(bindings, "INTEGRATION_TOKEN", {
      value: { idFromName: String, get: () => ({ resolveGateway }) },
    });
    const call = async (): Promise<number> => {
      const exec = createExecutionContext();
      const res = await proxyApp.fetch(
        new Request(`https://${ctx.host}${ctx.router}/items`, {
          headers: { authorization: `Bearer ${ctx.key}` },
        }),
        bindings,
        exec,
      );
      await res.text();
      await waitOnExecutionContext(exec);
      return res.status;
    };
    rows.delete(key);
    expect(await call()).toBe(404);
    expect(resolveGateway).toHaveBeenCalledExactlyOnceWith(key);
    rows.set(key, "bad");
    expect(await call()).toBe(503);
    rows.set(key, rows.get(await directoryKey(`legacy:${ctx.team.id}`))!);
    expect(await call()).toBe(503);
    get.mockRejectedValueOnce(new Error("KV unavailable"));
    expect(await call()).toBe(503);
    expect(resolveGateway).toHaveBeenCalledTimes(1);
    expect(apiCalls(upstream)).toHaveLength(0);
    rows.delete(key);
    resolveGateway.mockResolvedValueOnce(original);
    expect(await call()).toBe(200);
    expect(resolveGateway).toHaveBeenCalledTimes(2);
  });

  it("denies expired and revoked grants", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const { bindings, rows } = await published();
    const key = await directoryKey(ctx.host);
    const row = (await projections(backend)).records.get(key)!;
    for (const grant of row.grants) grant.expiresAt = Date.now() - 1;
    for (const grants of [row.grants, []]) {
      rows.set(key, await sealSnapshot(backend, key, { ...row, grants }));
      const exec = createExecutionContext();
      const headers = { authorization: `Bearer ${ctx.key}` };
      const attempt = new Request(`https://${ctx.host}${ctx.router}/items`, { headers });
      const res = await proxyApp.fetch(attempt, bindings, exec);
      expect(res.status).toBe(401);
      await res.text();
      await waitOnExecutionContext(exec);
    }
    expect(apiCalls(upstream)).toHaveLength(0);
  });
});
