import { describe, expect, it as bare, vi } from "vitest";

import { createKey } from "../../test/endpoint";
import { fakeProvider } from "../../test/fake-provider";
import { connected } from "./connected-proxy";
import { throughProxy } from "./through-proxy";
import { withAnalytics } from "./with-analytics";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);
const withoutValidKey: Record<string, string>[] = [{}, { authorization: "Bearer sgw_wrong" }];
const missing = "/in_0000000000000000/api/router/x";

type Caller = { host: string; headers: Record<string, string> };

/** The status of one call, and the status of each line it adds to the request log. */
async function logged(path: string, caller: Caller): Promise<[number, unknown[]]> {
  const proxyEnv = withAnalytics();
  const { res, settled } = await throughProxy(proxyEnv, path, caller);
  await res.arrayBuffer();
  await settled();
  return [res.status, proxyEnv.points.map(({ blobs }) => blobs?.[3])];
}

describe("calls without a valid key", () => {
  it("are not logged when the endpoint does not exist", async ({ upstream }) => {
    const { host } = await connected(upstream);
    for (const headers of withoutValidKey) {
      expect(await logged(missing, { host, headers })).toEqual([401, []]);
    }
  });

  it("are logged when the endpoint exists", async ({ upstream }) => {
    const { host, router } = await connected(upstream);
    for (const headers of withoutValidKey) {
      expect(await logged(`${router}/x`, { host, headers })).toEqual([401, ["401"]]);
    }
  });
});

describe("calls with a valid key", () => {
  it("are logged when the endpoint does not exist", async ({ upstream }) => {
    const ctx = await connected(upstream);
    const { key } = await createKey(ctx);
    const caller = { host: ctx.host, headers: { authorization: `Bearer ${key}` } };
    expect(await logged(missing, caller)).toEqual([404, ["404"]]);
  });
});
