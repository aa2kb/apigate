import { describe, expect, it as bare, vi } from "vitest";

import { ErrorSchema } from "../../schemas";
import { connect, connectedEndpoint, createKey } from "../../test/endpoint";
import { ACME } from "../../test/fake-oauth-api";
import { fakeProvider } from "../../test/fake-provider";
import type { TestProvider } from "../../test/fake-provider";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { uniqueEmail } from "../../test/unique-email";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

async function connected(): Promise<
  Awaited<ReturnType<typeof connectedEndpoint>> & { call: (path: string) => Promise<Response> }
> {
  const ctx = await connectedEndpoint(uniqueEmail("path"));
  const { key } = await createKey(ctx);
  const call = (path: string): Promise<Response> =>
    request(`/${ctx.team.id}/${ctx.integration.id}/api/router${path}`, {
      headers: { authorization: `Bearer ${key}` },
    });
  return { ...ctx, call };
}

/** URLs the provider was called on, without the token requests. */
const apiCalls = (upstream: TestProvider): string[] =>
  upstream.state.calls.map((c) => c.url).filter((url) => url !== ACME.tokenUrl);

describe("gateway path guard", () => {
  it.for<readonly [string, string]>([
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
  ])("refuses %s without calling the provider", async ([_name, path], { upstream }) => {
    const ctx = await connected();
    const res = await ctx.call(path);
    expect(res.status).toBe(400);
    expect((await readReply(res, ErrorSchema)).error.code).toBe("invalid_request");
    expect(apiCalls(upstream)).toEqual([]);
  });

  it.for<readonly [string, string]>([
    ["//evil.test/x", `${ACME.apiBaseUrl}/evil.test/x`],
    ["/%5C%5Cevil.test/x", `${ACME.apiBaseUrl}///evil.test/x`],
    ["/files/a..b/%20c", `${ACME.apiBaseUrl}/files/a..b/%20c`],
    ["/v2/items:batchGet?x=1", `${ACME.apiBaseUrl}/v2/items:batchGet?x=1`],
  ])("keeps %s under the API base URL", async ([path, sent], { upstream }) => {
    const ctx = await connected();
    expect((await ctx.call(path)).status).toBe(200);
    expect(apiCalls(upstream)).toEqual([sent]);
  });

  it("refuses a test path that leaves the API base URL", async ({ upstream }) => {
    const ctx = await connected();
    await request(ctx.base, {
      method: "PATCH",
      as: ctx.owner.as,
      json: { providerConfig: { ...ACME, testPath: String.raw`..\admin` } },
    });
    await connect(ctx);
    const res = await request(`${ctx.base}/test`, { method: "POST", as: ctx.owner.as });
    expect(res.status).toBe(400);
    expect(apiCalls(upstream)).toEqual([]);
  });
});
