import { describe, expect, it } from "vitest";

import { createCipher } from "./crypto";
import { sha256Hex } from "./hash";
import { randomSecret } from "./ids";

describe("createCipher", () => {
  it("encrypts and decrypts, with a fresh IV each time", async () => {
    const cipher = await createCipher(randomSecret(32));
    const a = await cipher.encrypt("refresh-token");
    const b = await cipher.encrypt("refresh-token");
    expect(a).not.toBe(b);
    expect(a.startsWith("v1.")).toBe(true);
    expect(await cipher.decrypt(a)).toBe("refresh-token");
  });

  it("rejects a value encrypted with another key", async () => {
    const value = await (await createCipher(randomSecret(32))).encrypt("x");
    await expect((await createCipher(randomSecret(32))).decrypt(value)).rejects.toThrow();
  });

  it("requires a 32-byte key", async () => {
    await expect(createCipher(undefined)).rejects.toThrow(/not set/);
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
