import { expect, it } from "vitest";

import { flowsSql } from "./flows-sql";

it("groups calls by gateway key and endpoint", () => {
  expect(flowsSql({ teamId: "tm_aaaaaaaaaaaaaaaa" }, "24h")).toContain(
    "GROUP BY key_id, integration_id",
  );
  expect(() => flowsSql({ teamId: "x' OR 1=1" }, "24h")).toThrow("Invalid team id");
});
