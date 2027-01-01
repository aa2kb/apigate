import { expect, it } from "vitest";

import { logsSql } from "./logs-sql";

it("lists logs newest first, with the calls each row stands for", () => {
  const sql = logsSql({ teamId: "tm_0123456789abcdef" }, "1h", { filter: {}, limit: 50 });
  expect(sql).toMatch(/ORDER BY timestamp DESC LIMIT 50 FORMAT JSON$/);
  expect(sql).toContain("_sample_interval AS calls");
});
