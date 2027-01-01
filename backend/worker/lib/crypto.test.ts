import { describe, expect, it } from "vitest";

import { createCipher } from "./crypto";
import { sha256Hex } from "./hash";
import { randomSecret } from "./random-secret";

describe("createCipher", () => {
  it("encrypts and decrypts, with a fresh IV each time", async () => {
    const cipher = await createCipher(randomSecret(32));
    const first = await cipher.encrypt("refresh-token");
    const second = await cipher.encrypt("refresh-token");
    expect(first).not.toBe(second);
    expect(first.startsWith("v1.")).toBe(true);
    expect(await cipher.decrypt(first)).toBe("refresh-token");
  });

  it("rejects a value encrypted with another key", async () => {
    const value = await (await createCipher(randomSecret(32))).encrypt("x");
    await expect((await createCipher(randomSecret(32))).decrypt(value)).rejects.toThrow();
  });

  it.each([undefined, ""])("rejects a missing key (%s)", async (key) => {
    await expect(createCipher(key)).rejects.toThrow(/not set/);
  });
  it("requires a 32-byte key", async () => {
    await expect(createCipher(randomSecret(16))).rejects.toThrow(/32 bytes/);
  });
});

describe("sha256Hex", () => {
  it("hashes like the standard", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
