import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it as bare, vi } from "vitest";

import { projections } from "../../directory/projections";
import { sealSnapshot } from "../../directory/seal-snapshot";
import { directoryKey } from "../../directory/snapshot";
import { requirePresent } from "../../lib/require-present";
import { testBindings } from "../../test/backend-bindings";
import { fakeProvider } from "../../test/fake-provider";
import { apiCalls } from "./api-calls";
import { connected } from "./connected-proxy";
import { published } from "./published-gateway";
import { proxyApp } from "./via-proxy";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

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
    const attempt = new Request(`https://${ctx.host}${ctx.router}/items`, {
      method: "POST",
      headers: { authorization: `Bearer ${ctx.key}` },
      body: "private-test-body",
    });
    const res = await proxyApp.fetch(attempt, bindings, exec);
    expect(res.status).toBe(200);
    await res.text();
    await waitOnExecutionContext(exec);
    expect(get).toHaveBeenCalledTimes(1);
    expect(getAccessToken).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
    const event = requirePresent(send.mock.calls[0]?.[0], "gateway event");
    expect(event.id).toBe(res.headers.get("x-gateway-request-id"));
    expect(Object.keys(event).toSorted()).toEqual(["data", "id", "kind"]);
    expect(JSON.stringify(event)).not.toContain(ctx.key);
    expect(JSON.stringify(event)).not.toContain("private-test-body");
  });
});

describe("isolated directory lookup", () => {
  it("asks the Backend once on a miss and refuses a bad entry", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const { bindings, rows, get } = await published();
    const key = await directoryKey(ctx.host);
    const original = requirePresent(rows.get(key), "published snapshot");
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
    rows.set(
      key,
      requirePresent(rows.get(await directoryKey(`legacy:${ctx.team.id}`)), "legacy snapshot"),
    );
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
});

describe("isolated grants", () => {
  it("denies expired and revoked grants", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const { bindings, rows } = await published();
    const key = await directoryKey(ctx.host);
    const backend = testBindings();
    const row = requirePresent((await projections(backend)).records.get(key), "gateway record");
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
