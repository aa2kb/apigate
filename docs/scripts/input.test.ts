import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, it, onTestFinished } from "vitest";

import { prepareDocs } from "./input.ts";

function createDocsSite(): { site: string; external: string } {
  const site = mkdtempSync(path.join(tmpdir(), "docs-input-"));
  onTestFinished(() => rmSync(site, { recursive: true, force: true }));
  const external = path.join(site, "outside");
  cpSync(path.join(import.meta.dirname, "../content"), path.join(site, "content"), {
    recursive: true,
  });
  cpSync(path.join(site, "content"), external, { recursive: true });
  writeFileSync(path.join(external, "index.mdx"), "test input");
  return { site, external };
}

it("uses release pages by default and refuses to mix sources", () => {
  const { site, external } = createDocsSite();
  prepareDocs(site, undefined);
  expect(readFileSync(path.join(site, "generated/docs/index.mdx"), "utf8")).toContain("pnpm demo");
  expect(() => prepareDocs(site, external)).toThrow(/clean checkout/);
});

it("takes only the selected input and removes obsolete generated pages", () => {
  const { site, external } = createDocsSite();
  prepareDocs(site, external);
  const file = path.join(site, "generated/docs/old.mdx");
  writeFileSync(file, "old");
  prepareDocs(site, external);
  expect(existsSync(file)).toBe(false);
  expect(readFileSync(path.join(site, "generated/docs/index.mdx"), "utf8")).toBe("test input");
  expect(() => prepareDocs(site, undefined)).toThrow(/clean checkout/);
});

it("rejects empty, incomplete and symlinked input without falling back", () => {
  const { site, external } = createDocsSite();
  expect(() => prepareDocs(site, "")).toThrow(/absolute/);
  const incomplete = path.join(site, "incomplete");
  mkdirSync(incomplete);
  expect(() => prepareDocs(site, incomplete)).toThrow(/Missing/);
  symlinkSync(path.join(external, "index.mdx"), path.join(external, "other.mdx"));
  expect(() => prepareDocs(site, external)).toThrow(/Unexpected/);
  expect(existsSync(path.join(site, "generated"))).toBe(false);
});
