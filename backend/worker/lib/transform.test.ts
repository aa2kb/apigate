import { describe, expect, it } from "vitest";

import {
  applyBodyRules,
  applyHeaderRules,
  emptyTransform,
  isJsonContentType,
  isProtectedHeader,
  parseStoredTransform,
  readBounded,
  validateTransform,
} from "./transform";
import type { BodyRule, HeaderRule, Transform } from "./transform";

const ctx = { requestId: "req123", now: () => new Date("2026-12-15T10:30:00.000Z") };
const body = (rule: Partial<BodyRule> & Pick<BodyRule, "action" | "path">): BodyRule => ({
  source: "custom",
  value: "null",
  ...rule,
});
const header = (rule: Partial<HeaderRule> & Pick<HeaderRule, "action" | "name">): HeaderRule => ({
  source: "custom",
  value: "",
  ...rule,
});

describe("header rules", () => {
  it("sets, overwrites and removes headers case-insensitively", () => {
    const h = new Headers({ "X-Region": "eu", "X-Internal-Debug": "1" });
    applyHeaderRules(
      h,
      [
        header({ action: "set", name: "x-region", value: "us" }),
        header({ action: "remove", name: "X-INTERNAL-DEBUG" }),
        header({ action: "set", name: "X-Request-ID", source: "id" }),
        header({ action: "set", name: "X-Sent-At", source: "time" }),
      ],
      ctx,
    );
    expect(h.get("x-region")).toBe("us");
    expect(h.has("x-internal-debug")).toBe(false);
    expect(h.get("x-request-id")).toBe("req123");
    expect(h.get("x-sent-at")).toBe("2026-12-15T10:30:00.000Z");
  });
});

describe("JSON body rules", () => {
  it("replaces, appends and creates in order and keeps custom JSON types", () => {
    const out = applyBodyRules(
      JSON.stringify({ region: "eu", tags: ["a"], metadata: {} }),
      [
        body({ action: "replace", path: "region", value: '"us"' }),
        body({ action: "append", path: "tags", value: '{"n":1}' }),
        body({ action: "create", path: "metadata.requestId", source: "id" }),
        body({ action: "create", path: "metadata.at", source: "time" }),
        body({ action: "create", path: "metadata.flag", value: "true" }),
        body({ action: "create", path: "metadata.count", value: "42" }),
        body({ action: "create", path: "metadata.none", value: "null" }),
      ],
      ctx,
    );
    expect(out.results.every((r) => r.status === "applied")).toBe(true);
    expect(JSON.parse(out.text!)).toEqual({
      region: "us",
      tags: ["a", { n: 1 }],
      metadata: {
        requestId: "req123",
        at: "2026-12-15T10:30:00.000Z",
        flag: true,
        count: 42,
        none: null,
      },
    });
  });

  it("applies later rules to what earlier rules created", () => {
    const out = applyBodyRules(
      "{}",
      [
        body({ action: "create", path: "a", value: "{}" }),
        body({ action: "create", path: "a.b", value: "[]" }),
        body({ action: "append", path: "a.b", value: "1" }),
      ],
      ctx,
    );
    expect(JSON.parse(out.text!)).toEqual({ a: { b: [1] } });
  });

  it("skips a rule that does not apply and keeps going", () => {
    const out = applyBodyRules(
      '{"a":1,"list":[1]}',
      [
        body({ action: "replace", path: "missing", value: "1" }),
        body({ action: "create", path: "a", value: "2" }),
        body({ action: "append", path: "a", value: "2" }),
        body({ action: "create", path: "deep.child", value: "2" }),
        body({ action: "create", path: "list.1", value: "2" }),
        body({ action: "replace", path: "list.0", value: "9" }),
      ],
      ctx,
    );
    expect(out.results.map((r) => r.status)).toEqual([
      "skipped",
      "skipped",
      "skipped",
      "skipped",
      "skipped",
      "applied",
    ]);
    expect(JSON.parse(out.text!)).toEqual({ a: 1, list: [9] });
  });

  it("passes non-JSON and oversized bodies through", () => {
    expect(
      applyBodyRules("hello", [body({ action: "create", path: "a", value: "1" })], ctx).text,
    ).toBeNull();
    expect(
      applyBodyRules('"str"', [body({ action: "create", path: "a", value: "1" })], ctx).text,
    ).toBeNull();
    const big = JSON.stringify({ x: "y".repeat(1024 * 1024) });
    const out = applyBodyRules(big, [body({ action: "create", path: "a", value: "1" })], ctx);
    expect(out.text).toBeNull();
    expect(out.note).toMatch(/1 MiB/);
  });

  it("does not touch the prototype", () => {
    const rules = [body({ action: "create", path: "__proto__.polluted", value: "1" })];
    expect(
      validateTransform({ ...emptyTransform(), request: { headers: [], body: rules } }),
    ).toHaveLength(1);
    applyBodyRules("{}", rules, ctx);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("validation", () => {
  const withRequest = (headers: HeaderRule[], bodyRules: BodyRule[] = []): Transform => ({
    ...emptyTransform(),
    request: { headers, body: bodyRules },
  });

  it("accepts an empty transform and ordinary rules", () => {
    expect(validateTransform(emptyTransform())).toEqual([]);
    expect(
      validateTransform(
        withRequest(
          [header({ action: "set", name: "X-Region", value: "us" })],
          [body({ action: "create", path: "a.b", value: '"x"' })],
        ),
      ),
    ).toEqual([]);
  });

  it("rejects protected headers in both directions, in any case", () => {
    const issues = validateTransform({
      request: {
        headers: [
          header({ action: "set", name: "Authorization", value: "x" }),
          header({ action: "remove", name: "X-GATEWAY-KEY" }),
        ],
        body: [],
      },
      response: {
        headers: [
          header({ action: "set", name: "Set-Cookie", value: "a=b" }),
          header({ action: "set", name: "Access-Control-Allow-Origin", value: "*" }),
        ],
        body: [],
      },
    });
    expect(issues).toHaveLength(4);
  });

  it("rejects the origin credential header, duplicates, bad names and bad values", () => {
    expect(
      validateTransform(withRequest([header({ action: "set", name: "X-Api-Key", value: "a" })]), [
        "x-api-key",
      ]),
    ).toHaveLength(1);
    expect(
      validateTransform(
        withRequest([
          header({ action: "set", name: "X-A", value: "a" }),
          header({ action: "remove", name: "x-a" }),
        ]),
      ),
    ).toHaveLength(1);
    expect(
      validateTransform(withRequest([header({ action: "set", name: "bad name", value: "a" })])),
    ).toHaveLength(1);
    expect(
      validateTransform(
        withRequest([header({ action: "set", name: "X-A", value: "a\r\nX-B: 1" })]),
      ),
    ).toHaveLength(1);
    expect(
      validateTransform(withRequest([header({ action: "set", name: "X-A", value: "" })])),
    ).toHaveLength(1);
    expect(
      validateTransform(withRequest([], [body({ action: "create", path: "a..b", value: "1" })])),
    ).toHaveLength(1);
    expect(
      validateTransform(withRequest([], [body({ action: "create", path: "a", value: "hello" })])),
    ).toHaveLength(1);
  });

  it("knows the protected list", () => {
    expect(isProtectedHeader("CF-Connecting-IP", "request")).toBe(true);
    expect(isProtectedHeader("X-Forwarded-For", "request")).toBe(true);
    expect(isProtectedHeader("Content-Type", "request")).toBe(false);
    expect(isProtectedHeader("Access-Control-Allow-Origin", "request")).toBe(false);
  });
});

describe("helpers", () => {
  it("reads stored transforms defensively", () => {
    expect(parseStoredTransform(null)).toEqual(emptyTransform());
    expect(parseStoredTransform("not json")).toEqual(emptyTransform());
    expect(
      parseStoredTransform(
        '{"request":{"headers":[{"action":"remove","name":"a","value":"","source":"custom"}]}}',
      ).request.headers,
    ).toHaveLength(1);
  });

  it("detects JSON content types", () => {
    expect(isJsonContentType("application/json; charset=utf-8")).toBe(true);
    expect(isJsonContentType("application/vnd.api+JSON")).toBe(true);
    expect(isJsonContentType("text/plain")).toBe(false);
    expect(isJsonContentType(null)).toBe(false);
  });

  it("reads a stream up to a limit and hands back the rest unchanged", async () => {
    const make = () =>
      new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new Uint8Array([1, 2, 3]));
          c.enqueue(new Uint8Array([4, 5, 6]));
          c.close();
        },
      });
    const small = await readBounded(make(), 10);
    expect(small.complete && Array.from(small.bytes)).toEqual([1, 2, 3, 4, 5, 6]);
    const big = await readBounded(make(), 4);
    expect(big.complete).toBe(false);
    if (!big.complete) {
      expect(Array.from(new Uint8Array(await new Response(big.stream).arrayBuffer()))).toEqual([
        1, 2, 3, 4, 5, 6,
      ]);
    }
  });
});
