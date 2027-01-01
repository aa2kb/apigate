import { expect, it } from "vitest";

import { groupP95 } from "./group-p95";

it("returns the smallest p95 that covers 95% of the requests", () => {
  expect(groupP95([])).toBe(0);
  expect(groupP95([{ p95: 240.4, weight: 10 }])).toBe(240);
  const busy = { p95: 50, weight: 95 };
  expect(groupP95([{ p95: 900, weight: 5 }, busy])).toBe(50);
  expect(groupP95([{ p95: 900, weight: 6 }, busy])).toBe(900);
});
