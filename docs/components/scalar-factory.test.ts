import { expect, it } from "vitest";

import { scalarFactory } from "./scalar-factory";

it("uses the named standalone export without calling it during loading", () => {
  const createApiReference = (): never => {
    throw new Error("Unexpected mount");
  };
  expect(scalarFactory({ createApiReference })).toBe(createApiReference);
});

it("refuses missing factories and non-callable exports", () => {
  for (const bundle of [null, {}, { createApiReference: "invalid" }]) {
    expect(() => scalarFactory(bundle)).toThrow("createApiReference is not a function");
  }
});
