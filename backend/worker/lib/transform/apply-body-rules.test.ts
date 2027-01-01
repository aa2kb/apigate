import { expect, it } from "vitest";

import { bodyRule, ruleContext } from "../../test/transform-rules";
import { parseJson } from "../parse-json";
import { applyBodyRules } from "./apply-body-rules";
import { emptyTransform } from "./empty-transform";
import { validateTransform } from "./validate-transform";

it("replaces, appends and creates in order and keeps custom JSON types", () => {
  const out = applyBodyRules(
    JSON.stringify({ region: "eu", tags: ["a"], metadata: {} }),
    [
      bodyRule({ action: "replace", path: "region", value: '"us"' }),
      bodyRule({ action: "append", path: "tags", value: '{"n":1}' }),
      bodyRule({ action: "create", path: "metadata.requestId", source: "id" }),
      bodyRule({ action: "create", path: "metadata.at", source: "time" }),
      bodyRule({ action: "create", path: "metadata.flag", value: "true" }),
      bodyRule({ action: "create", path: "metadata.count", value: "42" }),
      bodyRule({ action: "create", path: "metadata.none", value: "null" }),
    ],
    ruleContext,
  );
  expect(out.results.every((r) => r.status === "applied")).toBe(true);
  expect(parseJson(out.text ?? "")).toEqual({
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
      bodyRule({ action: "create", path: "a", value: "{}" }),
      bodyRule({ action: "create", path: "a.b", value: "[]" }),
      bodyRule({ action: "append", path: "a.b", value: "1" }),
    ],
    ruleContext,
  );
  expect(parseJson(out.text ?? "")).toEqual({ a: { b: [1] } });
});

it("skips a rule that does not apply and keeps going", () => {
  const out = applyBodyRules(
    '{"a":1,"list":[1]}',
    [
      bodyRule({ action: "replace", path: "missing", value: "1" }),
      bodyRule({ action: "create", path: "a", value: "2" }),
      bodyRule({ action: "append", path: "a", value: "2" }),
      bodyRule({ action: "create", path: "deep.child", value: "2" }),
      bodyRule({ action: "create", path: "list.1", value: "2" }),
      bodyRule({ action: "replace", path: "list.0", value: "9" }),
    ],
    ruleContext,
  );
  expect(out.results.map((r) => r.status)).toEqual([
    "skipped",
    "skipped",
    "skipped",
    "skipped",
    "skipped",
    "applied",
  ]);
  expect(parseJson(out.text ?? "")).toEqual({ a: 1, list: [9] });
});

it("passes non-JSON and oversized bodies through", () => {
  expect(
    applyBodyRules("hello", [bodyRule({ action: "create", path: "a", value: "1" })], ruleContext)
      .text,
  ).toBeNull();
  expect(
    applyBodyRules('"str"', [bodyRule({ action: "create", path: "a", value: "1" })], ruleContext)
      .text,
  ).toBeNull();
  const big = JSON.stringify({ x: "y".repeat(1024 * 1024) });
  const out = applyBodyRules(
    big,
    [bodyRule({ action: "create", path: "a", value: "1" })],
    ruleContext,
  );
  expect(out.text).toBeNull();
  expect(out.note).toMatch(/1 MiB/);
});

it("does not touch the prototype", () => {
  const rules = [bodyRule({ action: "create", path: "__proto__.polluted", value: "1" })];
  expect(
    validateTransform({ ...emptyTransform(), request: { headers: [], body: rules } }),
  ).toHaveLength(1);
  applyBodyRules("{}", rules, ruleContext);
  expect({}).not.toHaveProperty("polluted");
});
