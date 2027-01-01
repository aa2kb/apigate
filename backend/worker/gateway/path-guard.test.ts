import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { connect, connectedEndpoint, createKey } from "../test/endpoint";
import { ACME, createFakeOAuthApi } from "../test/fake-oauth-api";
import { request } from "../test/request";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

let n = 0;
let upstream: ReturnType<typeof createFakeOAuthApi>;

beforeEach(() => {
  upstream = createFakeOAuthApi();
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => upstream.handle(input, init));
});
afterEach(() => vi.restoreAllMocks());

async function connected() {
  const ctx = await connectedEndpoint(`path${++n}@example.com`);
  const { key } = await createKey(ctx);
  const call = (path: string) =>
    request(`/${ctx.team.id}/${ctx.integration.id}/api/router${path}`, {
      headers: { authorization: `Bearer ${key}` },
    });
  return { ...ctx, call };
}

/** URLs the provider was called on, without the token requests. */
const apiCalls = () =>
  upstream.state.calls.map((c) => c.url).filter((url) => url !== ACME.tokenUrl);

describe("gateway path guard", () => {
  it.each([
    ["encoded slashes", "/api%2F..%2F..%2Fadmin"],
    ["backslashes", "/a%5C..%5C..%5C..%5Cadmin"],
    ["mixed slashes", "/a/..%5C..%5Cadmin"],
    ["a tab inside the dots", "/.%09./admin"],
    ["a newline inside the dots", "/.%0A./admin"],
    ["trailing control character", "/..%01"],
    ["broken encoding", "/%E0%A4%A"],
    ["a space after encoded-slash dots", "/%2f..%20"],
    ["a control byte after encoded-slash dots", "/%2f..%01"],
    ["a null byte after encoded-slash dots", "/%2f..%00"],
    ["dots with a path parameter", "/..;/admin"],
  ])("refuses %s without calling the provider", async (_name, path) => {
    const ctx = await connected();
    const res = await ctx.call(path);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_request");
    expect(apiCalls()).toEqual([]);
  });

  it.each([
    ["//evil.test/x", `${ACME.apiBaseUrl}/evil.test/x`],
    ["/%5C%5Cevil.test/x", `${ACME.apiBaseUrl}///evil.test/x`],
    ["/files/a..b/%20c", `${ACME.apiBaseUrl}/files/a..b/%20c`],
    ["/v2/items:batchGet?x=1", `${ACME.apiBaseUrl}/v2/items:batchGet?x=1`],
  ])("keeps %s under the API base URL", async (path, sent) => {
    const ctx = await connected();
    expect((await ctx.call(path)).status).toBe(200);
    expect(apiCalls()).toEqual([sent]);
  });

  it("refuses a test path that leaves the API base URL", async () => {
    const ctx = await connected();
    await request(ctx.base, {
      method: "PATCH",
      as: ctx.owner.as,
      json: { providerConfig: { ...ACME, testPath: String.raw`..\admin` } },
    });
    await connect(ctx);
    const res = await request(`${ctx.base}/test`, { method: "POST", as: ctx.owner.as });
    expect(res.status).toBe(400);
    expect(apiCalls()).toEqual([]);
  });
});
