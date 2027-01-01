import { expect, it } from "vitest";

import { sanitizePath } from "./sanitize-path";

it("keeps only well-known words", () => {
  expect(sanitizePath("/inbox/a%40b?token=q")).toBe("/inbox/{value}");
  expect(sanitizePath("/acme/4711")).toBeNull();
  expect(sanitizePath("/inbox/1/2/3/4/5/6/7/8")).toBeNull();
});
