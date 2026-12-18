import { execFileSync } from "node:child_process";
import { it } from "vitest";

it("keeps the documentation, app paths and light and dark README artwork in sync", () => {
  execFileSync(process.execPath, ["scripts/brand.mjs", "--check"]);
});
