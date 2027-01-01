import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RETRY_BODY_LIMIT } from "./gateway/router";
import { connectedEndpoint, createKey } from "./test/endpoint";
import { createFakeOAuthApi } from "./test/fake-oauth-api";
import { query } from "./test/postgres";
import { request } from "./test/request";

vi.mock("./email/send", async () => (await import("./test/fake-email")).fakeEmailModule());

const json = async (res: Response) => (await res.json()) as any;
let n = 0;
let upstream: ReturnType<typeof createFakeOAuthApi>;
/** Overrides the provider's answer for API calls (not for the token endpoint). */
let apiAnswer: ((req: Request) => Response) | null;

beforeEach(() => {
  upstream = createFakeOAuthApi();
  apiAnswer = null;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = new Request(input, init);
    return apiAnswer && req.url.startsWith("https://api.acme.test")
      ? apiAnswer(req)
      : upstream.handle(req);
  });
});
afterEach(() => vi.restoreAllMocks());

async function connected() {
  const ctx = await connectedEndpoint(`gateway${++n}@example.com`);
  const { key } = await createKey(ctx, ctx.integration.id);
  const router = `/${ctx.team.id}/${ctx.integration.id}/api/router`;
  upstream.state.calls.length = 0;
  return { ...ctx, key: key as string, router, as: `Bearer ${key}` };
}

const apiCalls = () =>
  upstream.state.calls.filter((c) => c.url.startsWith("https://api.acme.test"));

/** The runtime sets content-length on real requests; a hand-built test request needs it spelled out. */
const post = (size: number) => ({
  method: "POST",
  body: "x".repeat(size),
  headers: { "content-type": "text/plain", "content-length": String(size) },
});

describe("parity: gateway", () => {
  it("replays a body of exactly the limit after the provider says 401", async () => {
    const ctx = await connected();
    upstream.state.validAccess.clear();
    const res = await request(`${ctx.router}/upload`, { as: ctx.as, ...post(RETRY_BODY_LIMIT) });
    expect(res.status).toBe(200);
    expect(upstream.state.refreshCalls).toBe(1);
    expect(apiCalls().map((c) => c.body.length)).toEqual([RETRY_BODY_LIMIT, RETRY_BODY_LIMIT]);
  });

  it("streams a larger body once and passes the 401 through", async () => {
    const ctx = await connected();
    upstream.state.validAccess.clear();
    const res = await request(`${ctx.router}/upload`, {
      as: ctx.as,
      ...post(RETRY_BODY_LIMIT + 1),
    });
    expect(res.status).toBe(401);
    expect(upstream.state.refreshCalls).toBe(0);
    expect(apiCalls().map((c) => c.body.length)).toEqual([RETRY_BODY_LIMIT + 1]);
  });

  it("drops the caller's own credentials and network headers", async () => {
    const ctx = await connected();
    const dropped = {
      cookie: "session=secret",
      "x-gateway-key": ctx.key,
      "x-forwarded-for": "203.0.113.7",
      "x-real-ip": "203.0.113.7",
      "cf-connecting-ip": "203.0.113.7",
      "proxy-authorization": "Basic abc",
      forwarded: "for=203.0.113.7",
      referer: "https://caller.example/page",
    };
    const res = await request(`${ctx.router}/items`, {
      as: ctx.as,
      headers: { ...dropped, "x-custom": "kept" },
    });
    expect(res.status).toBe(200);
    const sent = apiCalls()[0]!.headers;
    for (const name of [...Object.keys(dropped), "origin"]) {
      expect(sent[name], name).toBeUndefined();
    }
    expect(sent["x-custom"]).toBe("kept");
    expect(sent.authorization).toBe(`Bearer ${upstream.state.access}`);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("x-upstream")).toBe("acme");
    expect(res.headers.get("x-gateway-request-id")).toBeTruthy();
  });

  it("takes the key from x-gateway-key and forwards HEAD", async () => {
    const ctx = await connected();
    const res = await request(`${ctx.router}/items`, {
      method: "HEAD",
      headers: { "x-gateway-key": ctx.key },
    });
    expect(res.status).toBe(200);
    expect(apiCalls().map((c) => c.method)).toEqual(["HEAD"]);
  });

  it("passes provider redirects and errors through without following them", async () => {
    const ctx = await connected();
    let calls = 0;
    apiAnswer = () => (
      calls++,
      new Response(null, { status: 302, headers: { location: "https://elsewhere.example/next" } })
    );
    const moved = await request(`${ctx.router}/moved`, { as: ctx.as, redirect: "manual" });
    expect([moved.status, moved.headers.get("location"), calls]).toEqual([
      302,
      "https://elsewhere.example/next",
      1,
    ]);
    apiAnswer = () => new Response("slow down", { status: 429, headers: { "retry-after": "30" } });
    const limited = await request(`${ctx.router}/items`, { as: ctx.as });
    expect([limited.status, limited.headers.get("retry-after"), await limited.text()]).toEqual([
      429,
      "30",
      "slow down",
    ]);
  });

  it("streams the provider's answer before it has finished", async () => {
    const ctx = await connected();
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    apiAnswer = () => new Response(readable, { headers: { "content-type": "text/event-stream" } });
    const res = await request(`${ctx.router}/events`, { as: ctx.as });
    const writer = writable.getWriter();
    const reader = res.body!.getReader();
    const [, first] = await Promise.all([
      writer.write(new TextEncoder().encode("data: 1\n\n")),
      reader.read(),
    ]);
    expect(new TextDecoder().decode(first.value)).toBe("data: 1\n\n");
    await Promise.all([writer.close(), reader.read()]);
  });

  it("answers 502 when the provider can't be reached", async () => {
    const ctx = await connected();
    apiAnswer = () => {
      throw new TypeError("network down");
    };
    const res = await request(`${ctx.router}/items`, { as: ctx.as });
    expect([res.status, (await json(res)).error.code]).toEqual([502, "upstream_unreachable"]);
  });

  it("answers 409 when the endpoint isn't connected or needs reconnecting", async () => {
    const ctx = await connected();
    const state = async (status: string) => {
      await query("update connections set status = $1 where id = $2", [status, ctx.connection.id]);
      const res = await request(`${ctx.router}/items`, { as: ctx.as });
      return [res.status, (await json(res)).error.code];
    };
    expect(await state("ready")).toEqual([409, "not_connected"]);
    expect(await state("needs_reconnect")).toEqual([409, "needs_reconnect"]);
    expect(apiCalls()).toEqual([]);
  });
});
