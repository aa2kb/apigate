import { describe, expect, it } from "vitest";

import {
  autoTemplate,
  buildResolver,
  compileRule,
  inferFromSamples,
  learnPositions,
  previewRule,
  resolvePath,
  shapeOf,
  validateName,
} from "./path-groups";
import type { GroupRule } from "./path-groups";

const rule = (over: Partial<GroupRule>): GroupRule => ({
  id: "pg_1",
  name: "Task desserts",
  method: "GET",
  kind: "pattern",
  pattern: "/task/{id}/dessert",
  appliesFrom: 0,
  ...over,
});

describe("format rules", () => {
  it("recognises IDs, UUIDs and dates but keeps words", () => {
    expect(shapeOf("8841")).toBe("id");
    expect(shapeOf("a89b12c4-2f15-4acd-841d-139aad3e812a")).toBe("id");
    expect(shapeOf("2026-12-05")).toBe("date");
    expect(shapeOf("usr_8f3k2m1a")).toBe("id");
    expect(shapeOf("search")).toBeNull();
    expect(shapeOf("cherry-pie")).toBeNull();
    expect(shapeOf("v2")).toBeNull();
  });

  it("templates IDs and keeps literal segments", () => {
    expect(autoTemplate("/task/8841/dessert")).toEqual({
      template: "/task/{id}/dessert",
      source: "Auto",
    });
    expect(autoTemplate("/reports/2026-12-05/summary").template).toBe("/reports/{date}/summary");
    expect(autoTemplate("/api/v2/me")).toEqual({ template: "/api/v2/me", source: "Direct" });
    expect(autoTemplate("/")).toEqual({ template: "/", source: "Direct" });
  });
});

describe("learned positions", () => {
  const names = Array.from(
    { length: 25 },
    (_, i) => `/users/${["ann", "bob", "cy", "dee", "eve"][i % 5]}${"x".repeat(i)}/orders`,
  );
  it("learns a position with many different values", () => {
    const learned = learnPositions(names);
    expect(autoTemplate("/users/zed/orders", learned)).toEqual({
      template: "/users/{param}/orders",
      source: "Auto",
    });
    expect(autoTemplate("/users/zed/profile", learned).template).toBe("/users/zed/profile");
  });
  it("needs enough distinct values and ignores route words", () => {
    expect(autoTemplate("/users/zed/orders", learnPositions(names.slice(0, 5))).template).toBe(
      "/users/zed/orders",
    );
    const words = learnPositions(names.concat(["/users/search/orders"]));
    expect(autoTemplate("/users/search/orders", words).template).toBe("/users/search/orders");
  });
});

describe("rules", () => {
  it("compiles patterns and rejects unsafe ones", () => {
    const ok = compileRule({ kind: "pattern", pattern: "/task/{id}/dessert" });
    expect(ok.ok && ok.test("/task/abc/dessert")).toBe(true);
    expect(ok.ok && ok.test("/task/a/b/dessert")).toBe(false);
    expect(compileRule({ kind: "pattern", pattern: "/task/x" })).toMatchObject({ ok: false });
    expect(compileRule({ kind: "pattern", pattern: "/task/a{id}" })).toMatchObject({ ok: false });
    expect(compileRule({ kind: "pattern", pattern: "task/{id}" })).toMatchObject({ ok: false });
    expect(compileRule({ kind: "pattern", pattern: `/${"a/".repeat(20)}{id}` })).toMatchObject({
      ok: false,
    });
  });
  it("accepts only bounded regex segments", () => {
    const ok = compileRule({ kind: "regex", pattern: "^/task/[0-9]{1,8}/dessert$" });
    expect(ok.ok && ok.test("/task/8841/dessert")).toBe(true);
    expect(ok.ok && ok.test("/task/search/dessert")).toBe(false);
    for (const bad of [
      "^/(a+)+$",
      "^/task/.*$",
      "/task/[0-9]{1,8}",
      "^/task/[0-9]+$",
      "^/task/[0-9]{5,2}$",
      "^/(?=a)x$",
    ]) {
      expect(compileRule({ kind: "regex", pattern: bad })).toMatchObject({ ok: false });
    }
  });
  it("validates names", () => {
    expect(validateName("Task desserts")).toBeNull();
    expect(validateName("  ")).not.toBeNull();
    expect(validateName("x".repeat(61))).not.toBeNull();
  });
});

describe("resolving", () => {
  it("applies explicit rules before auto grouping, oldest first, with the method", () => {
    const r = buildResolver([
      rule({}),
      rule({ id: "pg_2", name: "Any task", method: "ANY", pattern: "/task/{x}/dessert" }),
    ]);
    expect(resolvePath(r, "GET", "/task/8841/dessert")).toMatchObject({
      template: "/task/{id}/dessert",
      source: "Direct",
      name: "Task desserts",
    });
    expect(resolvePath(r, "POST", "/task/8841/dessert")).toMatchObject({ name: "Any task" });
    expect(resolvePath(r, "GET", "/task/8841/other")).toMatchObject({
      template: "/task/{id}/other",
      source: "Auto",
    });
  });
  it("applies rules saved without regroup only to newer traffic", () => {
    const r = buildResolver([rule({ appliesFrom: 1000 })]);
    expect(resolvePath(r, "GET", "/task/search/dessert", 500).source).toBe("Direct");
    expect(resolvePath(r, "GET", "/task/search/dessert", 500).name).toBeUndefined();
    expect(resolvePath(r, "GET", "/task/search/dessert", 1500).name).toBe("Task desserts");
  });
});

describe("preview", () => {
  const rows = [
    { method: "GET", path: "/task/8841/dessert", requests: 10 },
    { method: "GET", path: "/task/9000/dessert", requests: 5 },
    { method: "GET", path: "/task/search/dessert", requests: 7 },
    { method: "GET", path: "/task/8841/other", requests: 3 },
    { method: "GET", path: "/health", requests: 1 },
  ];
  it("counts matches, nearby non-matches and overlaps", () => {
    const p = previewRule(
      { method: "GET", kind: "pattern", pattern: "/task/{id}/dessert" },
      rows,
      [],
    );
    expect(p).toMatchObject({ requests: 22, paths: 3, unmatched: 1 });
    expect(p.nonMatches).toEqual(["/task/8841/other"]);
    expect(p.overlaps).toEqual([{ source: "Auto", label: "/task/{id}/dessert" }]);
    expect(p.numericHint).toEqual({ kind: "regex", pattern: "^/task/[0-9]{1,4}/dessert$" });
  });
  it("throws a readable error for an unsupported rule", () => {
    expect(() => previewRule({ method: "ANY", kind: "regex", pattern: "^/a+$" }, rows, [])).toThrow(
      /bounded/,
    );
  });
});

describe("drafts from samples", () => {
  it("marks changing segments as parameters", () => {
    const r = inferFromSamples(["/task/1/dessert", "/task/2/dessert", "/task/3/dessert"]);
    expect(r).toMatchObject({ ok: true, pattern: "/task/{id}/dessert" });
  });
  it("needs 3 to 5 paths of the same shape that differ", () => {
    expect(inferFromSamples(["/a/1", "/a/2"])).toMatchObject({ ok: false });
    expect(inferFromSamples(["/a/1", "/a/2", "/b"])).toMatchObject({ ok: false });
    expect(inferFromSamples(["/a/1", "/a/1", "/a/1"])).toMatchObject({ ok: false });
  });
});
