import { expect, it } from "vitest";

import type { Decisions } from "../../../db/schema";
import { requirePresent } from "../../lib/require-present";
import { sampleTree } from "../../test/discovery-sample";
import { changeDecisions } from "./change-decisions";
import { initialDecisions } from "./initial-decisions";
import type { EndpointTree } from "./tree";

async function accountsOf(state: Decisions): Promise<EndpointTree> {
  return requirePresent((await sampleTree(state))[0], "the first endpoint");
}

async function addGroup(state: Decisions, name: string, prefix: string): Promise<void> {
  const tree = await sampleTree(state);
  changeDecisions(state, tree, { integrationId: "a", name, prefix, includeExisting: true });
}

it("does not steal routes and honors prefix boundaries", async () => {
  const state = initialDecisions();
  await addGroup(state, "Inbox", "/inbox/");
  await addGroup(state, "Empty", "/inter");
  const { groups } = await accountsOf(state);
  expect(groups.find((group) => group.name === "Empty")).toMatchObject({
    requests: 0,
    avgMs: null,
    successRate: null,
    errorRate: null,
  });
  expect(groups.find((group) => group.name === "Inbox")?.apis[0]?.source).toBe("Manual");
});

it("rejects cross-endpoint IDs and freezes choices", async () => {
  const state = initialDecisions();
  await addGroup(state, "Inbox", "/inbox");
  const tree = await sampleTree(state);
  const { ungrouped } = await accountsOf(state);
  const routeIds = ungrouped.apis.map((api) => api.id);
  expect(routeIds).toHaveLength(1);
  expect(() => {
    changeDecisions(state, tree, { integrationId: "b", groupId: "/users", routeIds });
  }).toThrow("Select only current ungrouped APIs on this endpoint.");
  changeDecisions(state, tree, { integrationId: "a", groupId: "/users", routeIds });
  for (const enabled of [false, true]) {
    changeDecisions(state, await sampleTree(state), { enabled });
    const { groups } = await accountsOf(state);
    expect(groups.find((group) => group.name === "Users")?.requests).toBe(120);
  }
});
