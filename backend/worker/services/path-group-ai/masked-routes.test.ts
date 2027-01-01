import { expect, it } from "vitest";

import { maskedRoutes } from "./masked-routes";

it("shows routes without IDs or personal values, then the saved patterns", () => {
  const rows = [
    { path: "/task/8841/dessert" },
    { path: "/users/jane@example.com/profile" },
    { path: `/files/${"x".repeat(33)}` },
  ];
  const rule = {
    id: "pg_1",
    name: "Recipes",
    method: "GET",
    kind: "pattern",
    pattern: "/recipes/{name}",
    appliesFrom: 0,
  } as const;
  const routes = maskedRoutes(rows, [rule]);
  expect(routes[0]).toBe("/task/{id}/dessert");
  expect(routes.at(-1)).toBe("/recipes/{name}");
  expect(routes.join("\n")).not.toMatch(/8841|jane|xxx/);
});
