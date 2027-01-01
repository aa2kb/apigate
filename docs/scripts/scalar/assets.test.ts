import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { copyScalarAssets, isShippedBundleFile, scalarAssetCopies } from "./assets.ts";

describe("self-hosted Scalar assets", () => {
  it("ships the ESM entry and chunks, never source maps or the UMD bundle", () => {
    expect(isShippedBundleFile("standalone.esm.js")).toBe(true);
    expect(isShippedBundleFile("chunks/index-abc.js")).toBe(true);
    expect(isShippedBundleFile("chunks/index-abc.js.map")).toBe(false);
    expect(isShippedBundleFile("standalone.esm.js.map")).toBe(false);
    expect(isShippedBundleFile("standalone.js")).toBe(false);
  });

  it("resolves the bundle and the font from node_modules", () => {
    const targets = scalarAssetCopies().map((c) => c.to);
    expect(targets).toContain("standalone.esm.js");
    expect(targets).toContain("geist.woff2");
    expect(targets.some((t) => t.startsWith("chunks/"))).toBe(true);
  });

  it("writes a fresh copy", () => {
    const out = path.join(mkdtempSync(path.join(tmpdir(), "scalar-")), "scalar");
    const count = copyScalarAssets(out);
    expect(existsSync(path.join(out, "standalone.esm.js"))).toBe(true);
    expect(existsSync(path.join(out, "geist.woff2"))).toBe(true);
    expect(
      readdirSync(out, { recursive: true }).filter((f) => String(f).endsWith(".js")).length + 1,
    ).toBe(count);
  });
});
