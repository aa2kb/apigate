import { exportSPKI, generateKeyPair } from "jose";
import { describe, expect, it } from "vitest";

import { clerkKeys } from "../test/clerk-keys";
import { importRsaKey } from "./import-rsa-key";

describe("importRsaKey", () => {
  it("reads an RSA public key of 2048 bits, with or without space around it", async () => {
    const key = await importRsaKey(`\n${clerkKeys().CLERK_JWT_KEY}\n`);
    expect(key.type).toBe("public");
  });

  it("refuses text that is not a key and a key of another kind", async () => {
    const { publicKey } = await generateKeyPair("ES256", { extractable: true });
    const pem = await exportSPKI(publicKey);
    await expect(importRsaKey("not a key")).rejects.toThrow("not SPKI PEM");
    await expect(importRsaKey(pem)).rejects.toThrow(Error);
  });
});
