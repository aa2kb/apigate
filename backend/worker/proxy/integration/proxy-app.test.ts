import { describe, expect, it as bare, vi } from "vitest";

import { ErrorSchema } from "../../schemas";
import { fakeProvider } from "../../test/fake-provider";
import type { TestProvider } from "../../test/fake-provider";
import { query } from "../../test/postgres";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { apiCalls } from "./api-calls";
import { connected } from "./connected-proxy";
import { viaProxy } from "./via-proxy";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

// The proxy Worker (docs/proxy-worker.md) must answer exactly like the main app on everything the router serves.
// Each case sends the same request to both and compares status, the headers that matter, and the body.

const errorCode = async (res: Response): Promise<string> =>
  (await readReply(res, ErrorSchema)).error.code;
type RequestRecord = TestProvider["state"]["calls"][number];

/** The API calls without their bodies. */
const requestHeads = (upstream: TestProvider): Omit<RequestRecord, "body">[] =>
  apiCalls(upstream).map(({ method, url, headers }) => ({ method, url, headers }));

/** The observable parts of an answer. */
async function shape(res: Response): Promise<{
  status: number;
  contentType: string | null;
  upstream: string | null;
  hasRequestId: boolean;
  body: string;
}> {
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
    expect(proxyCalls[0]?.headers["x-custom"]).toBe("kept");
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
});

describe("proxy failures", () => {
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
});

describe("proxy token updates", () => {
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
    expect(row.at).toBeGreaterThan(0);
  });
});
