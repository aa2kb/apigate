import { describe, expect, it as bare, vi } from "vitest";

import { RETRY_BODY_LIMIT } from "../gateway/read-body";
import { ErrorSchema } from "../schemas";
import { connectedEndpoint, createKey } from "../test/endpoint";
import { fakeProvider } from "../test/fake-provider";
import type { TestProvider } from "../test/fake-provider";
import { query } from "../test/postgres";
import { readChunk } from "../test/read-chunk";
import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import { uniqueEmail } from "../test/unique-email";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

/** Response settings of a stream of events. */
const EVENT_STREAM = { headers: { "content-type": "text/event-stream" } };
const SLOW_DOWN = { status: 429, headers: { "retry-after": "30" } };

const errorCode = async (res: Response): Promise<string> =>
  (await readReply(res, ErrorSchema)).error.code;

async function connected(
  upstream: TestProvider,
): Promise<
  Awaited<ReturnType<typeof connectedEndpoint>> & { key: string; router: string; as: string }
> {
  const ctx = await connectedEndpoint(uniqueEmail("gateway"));
  const { key } = await createKey(ctx, ctx.integration.id);
  const router = `/${ctx.team.id}/${ctx.integration.id}/api/router`;
  upstream.state.calls.length = 0;
  return { ...ctx, key, router, as: `Bearer ${key}` };
}

const apiCalls = (upstream: TestProvider): TestProvider["state"]["calls"] =>
  upstream.state.calls.filter((c) => c.url.startsWith("https://api.acme.test"));
const bodySizes = (upstream: TestProvider): number[] =>
  apiCalls(upstream).map((c) => c.body.length);

/** The runtime sets content-length on real requests; a hand-built test request needs it spelled out. */
const postBody = (size: number): RequestInit => ({
  method: "POST",
  body: "x".repeat(size),
  headers: { "content-type": "text/plain", "content-length": String(size) },
});

describe("parity: gateway", () => {
  it("replays a body of exactly the limit after the provider says 401", async ({ upstream }) => {
    const ctx = await connected(upstream);
    upstream.state.validAccess.clear();
    const res = await request(`${ctx.router}/upload`, {
      as: ctx.as,
      ...postBody(RETRY_BODY_LIMIT),
    });
    expect(res.status).toBe(200);
    expect(upstream.state.refreshCalls).toBe(1);
    expect(bodySizes(upstream)).toEqual([RETRY_BODY_LIMIT, RETRY_BODY_LIMIT]);
  });

  it("streams a larger body once and passes the 401 through", async ({ upstream }) => {
    const ctx = await connected(upstream);
    upstream.state.validAccess.clear();
    const res = await request(`${ctx.router}/upload`, {
      as: ctx.as,
      ...postBody(RETRY_BODY_LIMIT + 1),
    });
    expect(res.status).toBe(401);
    expect(upstream.state.refreshCalls).toBe(0);
    expect(bodySizes(upstream)).toEqual([RETRY_BODY_LIMIT + 1]);
  });
});

describe("gateway request headers", () => {
  it("drops the caller's own credentials and network headers", async ({ upstream }) => {
    const ctx = await connected(upstream);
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
    const sent = apiCalls(upstream)[0]!.headers;
    for (const name of [...Object.keys(dropped), "origin"]) {
      expect(sent[name], name).toBeUndefined();
    }
    expect(sent["x-custom"]).toBe("kept");
    expect(sent.authorization).toBe(`Bearer ${upstream.state.access}`);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("x-upstream")).toBe("acme");
    expect(res.headers.get("x-gateway-request-id")).toMatch(/.+/);
  });

  it("takes the key from x-gateway-key and forwards HEAD", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const res = await request(`${ctx.router}/items`, {
      method: "HEAD",
      headers: { "x-gateway-key": ctx.key },
    });
    expect(res.status).toBe(200);
    expect(apiCalls(upstream).map((c) => c.method)).toEqual(["HEAD"]);
  });
});

describe("gateway responses", () => {
  it("passes provider redirects and errors through unfollowed", async ({ upstream }) => {
    const ctx = await connected(upstream);
    let calls = 0;
    upstream.answer = () => {
      calls++;
      return new Response(null, {
        status: 302,
        headers: { location: "https://elsewhere.example/next" },
      });
    };
    const moved = await request(`${ctx.router}/moved`, { as: ctx.as, redirect: "manual" });
    expect([moved.status, moved.headers.get("location"), calls]).toEqual([
      302,
      "https://elsewhere.example/next",
      1,
    ]);
    upstream.answer = () => new Response("slow down", SLOW_DOWN);
    const limited = await request(`${ctx.router}/items`, { as: ctx.as });
    expect([limited.status, limited.headers.get("retry-after"), await limited.text()]).toEqual([
      429,
      "30",
      "slow down",
    ]);
  });

  it("streams the provider's answer before it has finished", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    upstream.answer = () => new Response(readable, EVENT_STREAM);
    const res = await request(`${ctx.router}/events`, { as: ctx.as });
    const writer = writable.getWriter();
    const reader = res.body!.getReader();
    const [, first] = await Promise.all([
      writer.write(new TextEncoder().encode("data: 1\n\n")),
      readChunk(reader),
    ]);
    expect(first).toBe("data: 1\n\n");
    await Promise.all([writer.close(), reader.read()]);
  });
});

describe("gateway failures", () => {
  it("answers 502 when the provider can't be reached", async ({ upstream }) => {
    const ctx = await connected(upstream);
    upstream.answer = () => {
      throw new TypeError("network down");
    };
    const res = await request(`${ctx.router}/items`, { as: ctx.as });
    expect([res.status, await errorCode(res)]).toEqual([502, "upstream_unreachable"]);
  });

  it("answers 409 when there is no connection or it has lapsed", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const state = async (status: string): Promise<(string | number)[]> => {
      await query("update connections set status = $1 where id = $2", [status, ctx.connection.id]);
      const res = await request(`${ctx.router}/items`, { as: ctx.as });
      return [res.status, await errorCode(res)];
    };
    expect(await state("ready")).toEqual([409, "not_connected"]);
    expect(await state("needs_reconnect")).toEqual([409, "needs_reconnect"]);
    expect(apiCalls(upstream)).toEqual([]);
  });
});
