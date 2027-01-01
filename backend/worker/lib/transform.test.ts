import { describe, expect, it } from "vitest";

import { bodyRule, ruleContext } from "../test/transform-rules";
import {
  applyHeaderRules,
  emptyTransform,
  isJsonContentType,
  parseStoredTransform,
  validateTransform,
} from "./transform";
import type { BodyRule, HeaderRule, Transform } from "./transform/model";
import { isProtectedHeader } from "./transform/protected-header";
import { readBounded } from "./transform/read-bounded";

const header = (rule: Partial<HeaderRule> & Pick<HeaderRule, "action" | "name">): HeaderRule => ({
  source: "custom",
  value: "",
  ...rule,
});

describe("header rules", () => {
  it("sets, overwrites and removes headers case-insensitively", () => {
    const headers = new Headers({ "X-Region": "eu", "X-Internal-Debug": "1" });
    applyHeaderRules(
      headers,
      [
        header({ action: "set", name: "x-region", value: "us" }),
        header({ action: "remove", name: "X-INTERNAL-DEBUG" }),
        header({ action: "set", name: "X-Request-ID", source: "id" }),
        header({ action: "set", name: "X-Sent-At", source: "time" }),
      ],
      ruleContext,
    );
    expect(headers.get("x-region")).toBe("us");
    expect(headers.has("x-internal-debug")).toBe(false);
    expect(headers.get("x-request-id")).toBe("req123");
    expect(headers.get("x-sent-at")).toBe("2026-12-15T10:30:00.000Z");
  });
});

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
        [bodyRule({ action: "create", path: "a.b", value: '"x"' })],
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
    validateTransform(withRequest([header({ action: "set", name: "X-A", value: "a\r\nX-B: 1" })])),
  ).toHaveLength(1);
  expect(
    validateTransform(withRequest([header({ action: "set", name: "X-A", value: "" })])),
  ).toHaveLength(1);
  expect(
    validateTransform(withRequest([], [bodyRule({ action: "create", path: "a..b", value: "1" })])),
  ).toHaveLength(1);
  expect(
    validateTransform(withRequest([], [bodyRule({ action: "create", path: "a", value: "hello" })])),
  ).toHaveLength(1);
});

it("knows the protected list", () => {
  expect(isProtectedHeader("CF-Connecting-IP", "request")).toBe(true);
  expect(isProtectedHeader("X-Forwarded-For", "request")).toBe(true);
  expect(isProtectedHeader("Content-Type", "request")).toBe(false);
  expect(isProtectedHeader("Access-Control-Allow-Origin", "request")).toBe(false);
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
    const makeStream = (): ReadableStream<Uint8Array> =>
      new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new Uint8Array([1, 2, 3]));
          c.enqueue(new Uint8Array([4, 5, 6]));
          c.close();
        },
      });
    const small = await readBounded(makeStream(), 10);
    expect(small.complete && [...small.bytes]).toEqual([1, 2, 3, 4, 5, 6]);
    const big = await readBounded(makeStream(), 4);
    expect(big.complete).toBe(false);
    if (!big.complete) {
      expect([...new Uint8Array(await new Response(big.stream).arrayBuffer())]).toEqual([
        1, 2, 3, 4, 5, 6,
      ]);
    }
  });
});
