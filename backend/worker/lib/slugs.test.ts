import { describe, expect, it } from "vitest";

import { normalizeSlug } from "./normalize-slug";
import { slugProblem } from "./slug-problem";
import { randomSlug } from "./slugs";

describe("team domain slugs", () => {
  it("creates random 8-character valid slugs", () => {
    const slug = randomSlug();
    expect(slug).toMatch(/^[0-9a-z]{8}$/);
    expect(slugProblem(slug)).toBeNull();
    expect(randomSlug()).not.toBe(slug);
  });

  it("normalizes typed input", () => {
    expect(normalizeSlug("  Acme-Prod ")).toBe("acme-prod");
  });

  it("rejects bad or reserved labels", () => {
    expect(slugProblem("ab")).toMatch(/3–32/);
    expect(slugProblem("a".repeat(33))).toMatch(/3–32/);
    expect(slugProblem("acme_prod")).toMatch(/letters, numbers and hyphens/);
    expect(slugProblem("-acme")).toMatch(/hyphen/);
    expect(slugProblem("acme--prod")).toMatch(/two hyphens/);
    expect(slugProblem("www")).toBe("This name is reserved");
    expect(slugProblem("acme-prod")).toBeNull();
  });
});
