import { describe, expect, it } from "vitest";

import { isEmailAllowed } from "./email-policy";
import { parseList } from "./parse-list";
import { toEmailPolicy } from "./to-email-policy";

const policy = toEmailPolicy({
  ALLOWED_EMAIL_DOMAINS: "example.com",
  ALLOWED_EMAILS: "smoke@example.dev",
});

describe("email policy", () => {
  it("parses comma-separated lists", () => {
    expect(parseList(" a.com, B.com ,,")).toEqual(["a.com", "b.com"]);
  });

  it.each([undefined, "", "   "])("treats an empty setting (%s) as no entries", (setting) => {
    expect(parseList(setting)).toEqual([]);
  });

  it("allows the configured domain, case-insensitively", () => {
    expect(isEmailAllowed("Jane.Doe@Example.com", policy)).toBe(true);
  });

  it("allows individually listed emails", () => {
    expect(isEmailAllowed("smoke@example.dev", policy)).toBe(true);
  });

  it("rejects other domains, look-alikes and missing emails", () => {
    expect(isEmailAllowed("someone@gmail.com", policy)).toBe(false);
    expect(isEmailAllowed("x@evil-example.com", policy)).toBe(false);
    expect(isEmailAllowed("x@example.com.evil.io", policy)).toBe(false);
    expect(isEmailAllowed("other@example.dev", policy)).toBe(false);
    expect(isEmailAllowed(undefined, policy)).toBe(false);
  });

  it("allows everyone when no policy is configured (local dev)", () => {
    expect(isEmailAllowed(undefined, toEmailPolicy({}))).toBe(true);
  });
});
