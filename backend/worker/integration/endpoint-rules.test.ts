import { describe, expect, it as bare, vi } from "vitest";

import { ErrorSchema } from "../schemas";
import { fakeProvider } from "../test/fake-provider";
import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import { rule } from "./body-rule";
import type { CustomEndpoint } from "./custom-endpoint";
import { endpoint } from "./custom-endpoint";
import { rules } from "./endpoint-rules";
import { header } from "./header-rule";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const PLAIN_TEXT = { headers: { "content-type": "text/plain" } };

const json = (res: Response): Promise<unknown> => res.json();
const jsonPost = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

async function saveStockRules(ctx: CustomEndpoint): Promise<Response> {
  return ctx.save(
    rules({
      request: {
        headers: [
          header("set", "X-Region", "us-east"),
          header("remove", "X-Internal-Debug"),
          header("set", "X-Request-ID", { source: "id" }),
          header("set", "X-Sent-At", { source: "time" }),
        ],
        body: [
          rule("replace", "region", '"us-east"'),
          rule("append", "tags", '"sync"'),
          rule("create", "metadata.requestId", { source: "id" }),
          rule("create", "metadata.sentAt", { source: "time" }),
          rule("create", "metadata.priority", "5"),
        ],
      },
      response: {
        headers: [
          header("set", "X-Served-By", "apigate"),
          header("remove", "X-Origin-Debug"),
          header("set", "X-Request-ID", { source: "id" }),
        ],
        body: [
          rule("create", "requestId", { source: "id" }),
          rule("append", "tags", '"filtered"'),
          rule("replace", "status", '"ok"'),
        ],
      },
    }),
  );
}
describe("endpoint customization: rules in the gateway", () => {
  it("rewrites the request and the response with one request ID", async ({ upstream }) => {
    const ctx = await endpoint();
    const saved = await saveStockRules(ctx);
    expect(saved.status).toBe(200);
    upstream.answer = () =>
      Response.json(
        { status: "available", tags: ["stock"] },
        { headers: { "x-origin-debug": "trace", "x-upstream": "acme" } },
      );

    const res = await request(`${ctx.router}/stock`, {
      as: ctx.as,
      ...jsonPost({ region: "eu", tags: ["inventory"], metadata: {} }),
      headers: { "content-type": "application/json", "x-region": "eu", "x-internal-debug": "1" },
    });
    expect(res.status).toBe(200);
    const id = res.headers.get("x-gateway-request-id");

    const sent = upstream.sent[0];
    if (!sent) throw new Error("Missing origin request");
    expect(sent.headers["x-region"]).toBe("us-east");
    expect(sent.headers["x-internal-debug"]).toBeUndefined();
    expect(sent.headers["x-request-id"]).toBe(id);
    expect(sent.headers["x-sent-at"]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    const sentBody: unknown = await sent.request.json();
    expect(sentBody).toMatchObject({
      region: "us-east",
      tags: ["inventory", "sync"],
      metadata: { requestId: id, priority: 5 },
    });
    expect(sentBody).toHaveProperty("metadata.sentAt", sent.headers["x-sent-at"]);
    expect(sent.headers.authorization).toBe(`Bearer ${upstream.state.access}`);

    expect(res.headers.get("x-served-by")).toBe("apigate");
    expect(res.headers.get("x-origin-debug")).toBeNull();
    expect(res.headers.get("x-upstream")).toBe("acme");
    expect(res.headers.get("x-request-id")).toBe(id);
    expect(await json(res)).toEqual({ status: "ok", tags: ["stock", "filtered"], requestId: id });
  });
});

describe("endpoint customization: untouched responses", () => {
  it("leaves non-JSON bodies, skipped rules and gateway errors alone", async ({ upstream }) => {
    const ctx = await endpoint();
    await ctx.save(
      rules({
        request: { body: [rule("create", "a", "1")] },
        response: { headers: [header("set", "X-Always", "yes")], body: [rule("create", "a", "1")] },
      }),
    );
    upstream.answer = () => new Response("plain text", PLAIN_TEXT);
    const res = await request(`${ctx.router}/text`, {
      as: ctx.as,
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "hello",
    });
    expect(await upstream.sent[0]?.request.text()).toBe("hello");
    expect(await res.text()).toBe("plain text");
    expect(res.headers.get("x-always")).toBe("yes");

    // Invalid JSON with a JSON content type is sent as it came.
    const bad = await request(`${ctx.router}/text`, {
      as: ctx.as,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    expect(bad.status).toBe(200);
    expect(await upstream.sent[1]?.request.text()).toBe("{not json");

    // A rule that doesn't apply (key exists) is skipped, the call still goes through.
    upstream.answer = () => Response.json({ a: 0 });
    const kept = await request(`${ctx.router}/x`, { as: ctx.as });
    expect(await json(kept)).toEqual({ a: 0 });

    // Gateway errors are not the origin's response: no rules apply.
    const denied = await request(`${ctx.router}/x`, { headers: { "x-gateway-key": "sgw_wrong" } });
    expect(denied.status).toBe(401);
    expect(denied.headers.get("x-always")).toBeNull();
  });
});

describe("endpoint customization: protected fields", () => {
  it("keeps the credential out of reach of rules", async () => {
    const ctx = await endpoint();
    for (const name of [
      "Authorization",
      "x-gateway-key",
      "X-CLIENT-ID",
      "Host",
      "cf-ray",
      "x-gateway-request-id",
    ]) {
      const res = await ctx.save(rules({ request: { headers: [header("set", name, "x")] } }));
      expect([name, res.status]).toEqual([name, 400]);
    }
    const res = await ctx.save(
      rules({
        response: {
          headers: [
            header("set", "Set-Cookie", "a=b"),
            header("set", "Access-Control-Allow-Origin", "*"),
          ],
        },
      }),
    );
    expect(res.status).toBe(400);
    expect((await readReply(res, ErrorSchema)).error.message).toMatch(/protected/);
  });
});

describe("endpoint customization: rule validation", () => {
  it("refuses bad rules with a clear message", async () => {
    const ctx = await endpoint();
    const bad = async (transform: unknown): Promise<string> => {
      const res = await ctx.save(transform);
      expect(res.status).toBe(400);
      return (await readReply(res, ErrorSchema)).error.message;
    };
    expect(await bad(rules({ request: { body: [rule("create", "a..b", "1")] } }))).toMatch(
      /not a valid JSON path/,
    );
    expect(await bad(rules({ request: { body: [rule("create", "a", "hello")] } }))).toMatch(
      /not valid JSON/,
    );
    expect(await bad(rules({ request: { body: [rule("create", "__proto__.x", "1")] } }))).toMatch(
      /not a valid JSON path/,
    );
    expect(
      await bad(
        rules({ response: { headers: [header("set", "X-A", "1"), header("remove", "x-a")] } }),
      ),
    ).toMatch(/more than one rule/);
    expect(await bad(rules({ response: { headers: [header("set", "X-A", "")] } }))).toMatch(
      /needs a value/,
    );
    // Nothing was saved.
    const shown = await json(await request(ctx.ebase, { as: ctx.owner.as }));
    expect(shown).toHaveProperty("transform", rules({}));
  });
});
