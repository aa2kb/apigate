import { describe, expect, it } from "vitest";

import { HttpError } from "../lib/errors";
import {
  createCloudflareSaas,
  createSimulatedSaas,
  saasClient,
  toSaasHostname,
} from "./cloudflare-saas";

type Call = { url: string; method: string; auth: string | null; body: unknown };

function parseBody(body: unknown): unknown {
  if (body == null || body === "") return null;
  if (typeof body !== "string") throw new TypeError("Expected JSON");
  return JSON.parse(body);
}

/** A fake Custom Hostnames API that answers with `reply`. */
function fakeApi(reply: (call: Call) => Response): { calls: Call[]; fetchFn: typeof fetch } {
  const calls: Call[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    if (typeof input !== "string") throw new TypeError("Expected a hostname API URL");
    const call = {
      url: input,
      method: init?.method ?? "GET",
      auth: new Headers(init?.headers).get("authorization"),
      body: parseBody(init?.body),
    };
    calls.push(call);
    return reply(call);
  };
  return { calls, fetchFn };
}

const ok = (result: unknown): Response => Response.json({ success: true, errors: [], result });

describe("Cloudflare for SaaS client", () => {
  it("maps hostname and certificate states", () => {
    expect(toSaasHostname({ id: "a", status: "active", ssl: { status: "active" } }).status).toBe(
      "active",
    );
    expect(
      toSaasHostname({ id: "a", status: "pending", ssl: { status: "pending_validation" } }).status,
    ).toBe("pending");
    expect(
      toSaasHostname({ id: "a", status: "active", ssl: { status: "pending_deployment" } }).status,
    ).toBe("pending");
    expect(toSaasHostname({ id: "a", status: "moved" }).status).toBe("failed");
    expect(
      toSaasHostname({ id: "a", status: "pending", ssl: { status: "validation_timed_out" } })
        .status,
    ).toBe("failed");
    expect(
      toSaasHostname({
        id: "a",
        verification_errors: ["no CNAME"],
        ssl: { validation_errors: [{ message: "bad" }] },
      }).errors,
    ).toEqual(["no CNAME", "bad"]);
  });
});

describe("Custom hostname requests", () => {
  it("creates a hostname with HTTP validation and the zone token", async () => {
    const api = fakeApi(() =>
      ok({ id: "cf1", status: "pending", ssl: { status: "initializing" } }),
    );
    const saas = createCloudflareSaas("tok", "zone1", api.fetchFn);
    expect(await saas.create("api.acme.com")).toEqual({
      id: "cf1",
      status: "pending",
      sslStatus: "initializing",
      errors: [],
    });
    expect(api.calls[0]).toMatchObject({
      url: "https://api.cloudflare.com/client/v4/zones/zone1/custom_hostnames",
      method: "POST",
      auth: "Bearer tok",
      body: { hostname: "api.acme.com", ssl: { method: "http", type: "dv" } },
    });
  });

  it("returns null for a hostname Cloudflare no longer has and ignores 404 on delete", async () => {
    const api = fakeApi(() =>
      Response.json({ success: false, errors: [{ message: "not found" }] }, { status: 404 }),
    );
    const saas = createCloudflareSaas("tok", "zone1", api.fetchFn);
    expect(await saas.get("gone")).toBeNull();
    await expect(saas.remove("gone")).resolves.toBeUndefined();
    expect(api.calls.map((c) => `${c.method} ${c.url.split("/").at(-1)}`)).toEqual([
      "GET gone",
      "DELETE gone",
    ]);
  });
});

describe("Custom hostname failures", () => {
  it("rejects an invalid hostname instead of storing an invalid ID", async () => {
    const api = fakeApi(() => ok({ id: 8 }));
    await expect(
      createCloudflareSaas("tok", "zone1", api.fetchFn).get("cf1"),
    ).rejects.toMatchObject({ status: 502, code: "cloudflare_error" });
  });
  it("turns Cloudflare errors into a 502 with Cloudflare's message", async () => {
    const api = fakeApi(() =>
      Response.json(
        { success: false, errors: [{ message: "Duplicate custom hostname found." }] },
        { status: 409 },
      ),
    );
    const error = await createCloudflareSaas("tok", "zone1", api.fetchFn)
      .create("api.acme.com")
      .catch((error_: unknown) => error_);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      status: 502,
      code: "cloudflare_error",
      message: "Duplicate custom hostname found.",
    });
  });

  it("simulates locally and refuses to run unconfigured in production", async () => {
    expect((await createSimulatedSaas().create("api.acme.com")).status).toBe("active");
    expect(() => saasClient({})).toThrow(/aren't set up/);
  });
});
