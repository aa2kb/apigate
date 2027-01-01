import { describe, expect, it } from "vitest";

import { fromBase64Url } from "./from-base64url";
import { newId } from "./ids";
import { isId } from "./is-id";
import { randomSecret } from "./random-secret";
import { toBase64Url } from "./to-base64url";

describe("ids", () => {
  it("creates prefixed ids that validate", () => {
    const id = newId("tm");
    expect(id).toMatch(/^tm_[0-9a-z]{16}$/);
    expect(isId("tm", id)).toBe(true);
    expect(isId("in", id)).toBe(false);
    expect(newId("tm")).not.toBe(id);
  });

  it("round-trips base64url", () => {
    const bytes = new Uint8Array([0, 250, 251, 252, 253, 254, 255]);
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
    expect(randomSecret()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});
