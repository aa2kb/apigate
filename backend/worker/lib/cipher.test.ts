import { expect, it } from "vitest";

import { getCipher } from "./cipher";

const env = { TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64") };

it("keeps no cipher between calls", () => {
  expect(getCipher(env)).not.toBe(getCipher(env));
});

it("decrypts what an earlier cipher with the same key encrypted", async () => {
  const encrypted = await (await getCipher(env)).encrypt("secret token");
  const cipher = await getCipher(env);
  expect(await cipher.decrypt(encrypted)).toBe("secret token");
});
