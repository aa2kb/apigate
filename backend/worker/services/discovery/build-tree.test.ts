import { expect, it } from "vitest";

import { defaultGatewayId } from "../../lib/ids";
import { SAMPLE_TEAM, sampleTree } from "../../test/discovery-sample";
import { initialDecisions } from "./initial-decisions";

it("normalizes separately, preserves redirects in denominators and weights timed samples", async () => {
  const [accounts, cases] = await sampleTree(initialDecisions());
  expect(accounts?.groups[0]).toMatchObject({
    name: "Users",
    prefix: "/users",
    requests: 110,
    successRate: 96.36,
    errorRate: 1.82,
    avgMs: 26,
  });
  expect(accounts?.groups[0]?.apis[0]).toMatchObject({
    path: "/users/{id}",
    method: "GET",
    requests: 100,
    successRate: 98,
    errorRate: 1,
    avgMs: 19,
  });
  expect(accounts?.ungrouped).toMatchObject({
    requests: 20,
    successRate: 80,
    errorRate: 10,
    avgMs: 100,
  });
  expect(cases?.groups[0]).toMatchObject({ name: "Users", requests: 10 });
});

it("counts only the calls through the chosen gateway", async () => {
  const [accounts] = await sampleTree(initialDecisions(), defaultGatewayId(SAMPLE_TEAM));
  expect(accounts?.groups[0]?.requests).toBe(20);
});
