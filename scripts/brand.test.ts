import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import { it, expect } from "vitest";

const repo = path.resolve(import.meta.dirname, "..");
const at = (file: string): string => path.join(repo, file);

it("keeps the documentation, app paths and light and dark README artwork in sync", () => {
  expect(() =>
    execFileSync(process.execPath, ["scripts/brand.ts", "--check"], { cwd: repo }),
  ).not.toThrow();
});

it("inverts both standalone SVGs when the browser uses a dark theme", () => {
  for (const name of ["apigate", "gate"]) {
    const svg = readFileSync(at(`docs/public/${name}.svg`), "utf8");
    expect(svg).toContain("prefers-color-scheme: dark");
    expect(svg).toContain("fill:#fff");
    expect(svg).toContain("fill:#0d162c");
  }
});

it("keeps the cut tile to the left of the lowercase wordmark", () => {
  const master = readFileSync(at("docs/public/apigate.svg"), "utf8");
  expect(master).toContain('width="1680" height="420"');
  expect(master).toMatch(/id="wordmark"[^>]*translate\(1286\.25 /);
  for (const theme of ["light", "dark"]) {
    const banner = readFileSync(at(`.github/assets/flow-${theme}.svg`), "utf8");
    expect(banner).toMatch(/id="letters"><svg x="56"[^>]*width="112".*<svg x="200"/);
  }
});
