import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";

import { createDb } from "../../db/client";
import { addEndpoint, setupEndpoint } from "../test/endpoint";
import { readReviewBatch } from "../test/read-review-batch";
import { load } from "./discovery";
import { reviewTeam } from "./discovery-review";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());
afterEach(() => vi.restoreAllMocks());

it("records a failed review without applying a partially valid route batch", async () => {
  const ctx = await setupEndpoint("invalid-routes@example.com");
  const { integration } = await addEndpoint(ctx, { connectionId: null });
  const data = ["/messages", "/inbox/send/alpha", "/inbox/send/beta"].map((path) => ({
    endpoint: integration.id,
    gateway: "",
    method: "GET",
    path,
    requests: 10,
    successes: 10,
    errors: 0,
    timed: 0,
    duration_sum: 0,
    t: "2026-12-17 01:00:00",
  }));
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ data }));
  const local = { CF_ACCOUNT_ID: "test", CF_ANALYTICS_TOKEN: "test", OPENAI_API_KEY: "test" };
  const db = createDb(env);
  const content = '{"matches":["/messages",42]}';
  const model = vi.fn(async (_url: unknown, _init?: RequestInit) =>
    Response.json({ choices: [{ message: { content } }] }),
  );
  await reviewTeam(db, local, ctx.team.id, Date.now(), model);
  expect(model).toHaveBeenCalledTimes(1);
  expect(readReviewBatch(model.mock.calls[0]?.[1]?.body).items).toHaveLength(2);
  const { state } = await load(db, ctx.team.id);
  expect(state.review).toMatchObject({ status: "Failed", assigned: 0, reviewed: 0 });
  expect(Object.values(state.endpoints[integration.id]?.choices ?? {})).toEqual([
    { groupId: "/messages", source: "Pattern" },
  ]);
});
