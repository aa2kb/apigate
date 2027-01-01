import { expect, it } from "vitest";

import { readBrand } from "./read-brand.ts";

it("uses only the exported SVG paths", () => {
  const artwork = { tile: "M1Z", gate: "M2Z", wordmark: "M3Z" };
  expect(readBrand(JSON.stringify({ ...artwork, extra: true }))).toEqual(artwork);
});

it("rejects invalid JSON, missing paths and non-text values", () => {
  expect(() => readBrand("{")).toThrow(SyntaxError);
  for (const input of [null, {}, { tile: 2 }, { tile: "", gate: "" }]) {
    expect(() => readBrand(JSON.stringify(input))).toThrow(TypeError);
  }
});
