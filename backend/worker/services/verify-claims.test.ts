import { afterEach, describe, expect, it, vi } from "vitest";

import type { Rule } from "../schemas-identity";
import { clerkKeys } from "../test/clerk-keys";
import { sessionToken } from "../test/sign-in";
import { verifyClaims } from "./verify-claims";

const jwt = {
  header: "x-identity",
  issuer: "https://issuer.example.com",
  audience: "api",
  publicKey: clerkKeys().CLERK_JWT_KEY,
};
const good = { iss: jwt.issuer, aud: jwt.audience, sub: "person-1" };
const carrying = (token: string): Request =>
  new Request("https://gateway.example.com", { headers: { "x-identity": `Bearer ${token}` } });

afterEach(() => {
  vi.restoreAllMocks();
});

/** A rule without JWT verification. */
const untrusted: Rule["jwt"] = undefined;

describe("verifyClaims", () => {
  it("returns the claims of a valid token", async () => {
    const claims = await verifyClaims(carrying(await sessionToken(good)), jwt);
    expect(claims).toMatchObject({ sub: "person-1" });
  });

  it("returns nothing, without a log line, for a token that can't be trusted", async () => {
    const print = vi.spyOn(console, "error").mockReturnValue();
    const expired = await sessionToken(good, -120);
    const foreign = await sessionToken({ ...good, iss: "https://other.example.com" });
    const replies = ["", "junk", "a.b.c", expired, foreign].map(async (token) =>
      verifyClaims(carrying(token), jwt),
    );
    expect(await Promise.all(replies)).toEqual([null, null, null, null, null]);
    expect(await verifyClaims(carrying(expired), untrusted)).toBeNull();
    expect(print).not.toHaveBeenCalled();
  });

  it("logs a saved key that can't be read", async () => {
    const print = vi.spyOn(console, "error").mockReturnValue();
    const request = carrying(await sessionToken(good));
    expect(await verifyClaims(request, { ...jwt, publicKey: "broken" })).toBeNull();
    expect(print).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('"identity.claims"'));
  });
});
