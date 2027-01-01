import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { connect, fill, setupEndpoint } from "../test/endpoint";
import { ACME, createFakeOAuthApi } from "../test/fake-oauth-api";
import { query } from "../test/postgres";
import { request } from "../test/request";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

let n = 0;
let upstream: ReturnType<typeof createFakeOAuthApi>;

beforeEach(() => {
  upstream = createFakeOAuthApi();
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => upstream.handle(input, init));
});
afterEach(() => vi.restoreAllMocks());

async function saved() {
  const ctx = await setupEndpoint(`secret${++n}@example.com`);
  await fill(ctx);
  const patch = async (json: object) => {
    const res = await request(ctx.base, { method: "PATCH", as: ctx.owner.as, json });
    expect(res.status).toBe(200);
    return (
      (await res.json()) as {
        connection: { status: string; hasClientSecret: boolean; token: unknown };
      }
    ).connection;
  };
  const storedSecret = async () =>
    (
      await query<{ client_secret_enc: string | null }>(
        "select client_secret_enc from connections where id = $1",
        [ctx.connection.id],
      )
    ).client_secret_enc;
  return { ...ctx, patch, storedSecret };
}

describe("the saved client secret never follows a new destination", () => {
  it.each([
    ["the token URL", { tokenUrl: "https://evil.test/token" }],
    ["the authorize URL", { authorizeUrl: "https://evil.test/authorize" }],
    ["the API base URL", { apiBaseUrl: "https://evil.test/v1" }],
    ["client authentication", { clientAuth: "basic" }],
    ["a cleared URL", { tokenUrl: "" }],
  ])("is removed when %s changes", async (_name, change) => {
    const ctx = await saved();
    await connect(ctx);
    const after = await ctx.patch({ providerConfig: { ...ACME, ...change } });
    expect(after).toMatchObject({ status: "draft", hasClientSecret: false, token: null });
    expect(await ctx.storedSecret()).toBeNull();
    expect(
      (await request(`${ctx.base}/authorize`, { method: "POST", as: ctx.owner.as })).status,
    ).toBe(400);
  });

  it("is removed when all settings are cleared", async () => {
    const ctx = await saved();
    expect(await ctx.patch({ providerConfig: null })).toMatchObject({ hasClientSecret: false });
  });

  it.each([
    ["the same settings again", { ...ACME }],
    ["the default client authentication spelled out", { ...ACME, clientAuth: "body" }],
    ["a scope and test path", { ...ACME, scope: "read", testPath: "users/me" }],
  ])("stays with %s", async (_name, providerConfig) => {
    const ctx = await saved();
    const before = await ctx.storedSecret();
    expect(await ctx.patch({ providerConfig })).toMatchObject({
      status: "ready",
      hasClientSecret: true,
    });
    expect(await ctx.storedSecret()).toBe(before);
  });

  it("is replaced when the new URL comes with the secret", async () => {
    const ctx = await saved();
    const after = await ctx.patch({
      providerConfig: { ...ACME, tokenUrl: "https://auth.acme.test/token2" },
      clientSecret: "secret789",
    });
    expect(after).toMatchObject({ status: "ready", hasClientSecret: true });
  });
});
