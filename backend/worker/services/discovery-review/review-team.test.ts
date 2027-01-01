import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";

import { createDb } from "../../../db/client";
import type { Decisions } from "../../../db/schema";
import { requirePresent } from "../../lib/require-present";
import { DAY } from "../../lib/time";
import { discoveryRow } from "../../test/discovery-row";
import { addEndpoint, setupEndpoint } from "../../test/endpoint";
import { readReviewBatch } from "../../test/read-review-batch";
import { buildTree } from "../discovery/build-tree";
import { changeDecisions } from "../discovery/change-decisions";
import type { DiscoveryRow } from "../discovery/discovery-sql";
import { loadDecisions } from "../discovery/load-decisions";
import { saveDecisions } from "../discovery/save-decisions";
import { reviewTeam } from "./review-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
afterEach(() => vi.restoreAllMocks());

const KEYS = { CF_ACCOUNT_ID: "test", CF_ANALYTICS_TOKEN: "test", OPENAI_API_KEY: "test" };

const modelReply = (content: string): Response =>
  Response.json({ choices: [{ message: { content } }] });

type Team = {
  teamId: string;
  endpoint: string;
  review: (day: number, model: typeof fetch) => Promise<void>;
  readState: () => Promise<Decisions>;
};

/** A team with one endpoint that Analytics Engine reports these rows for. */
async function teamWithTraffic(email: string, rows: DiscoveryRow[]): Promise<Team> {
  const ctx = await setupEndpoint(email);
  const { integration } = await addEndpoint(ctx, { connectionId: null });
  const data = rows.map((row) => ({ ...row, endpoint: integration.id }));
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ data }));
  const db = createDb(env);
  const teamId = ctx.team.id;
  return {
    teamId,
    endpoint: integration.id,
    review: async (day, fetcher) =>
      reviewTeam({ db, env: { ...env, ...KEYS } }, teamId, { now: day * DAY, fetcher }),
    readState: async () => (await loadDecisions(db, teamId)).state,
  };
}

/** A model that puts every route in the messages group and keeps what it was sent. */
function messagesModel(): { payloads: string[]; model: typeof fetch } {
  const payloads: string[] = [];
  const model: typeof fetch = async (_, init) => {
    const { payload, items } = readReviewBatch(init?.body);
    payloads.push(payload);
    return modelReply(JSON.stringify({ matches: items.map(() => "/messages") }));
  };
  return { payloads, model };
}

const BUSY_ROWS = [
  discoveryRow("/messages"),
  ...Array.from("abcdefghijklmn", (letter) => discoveryRow(`/inbox/send/private${letter}`)),
];

/** Moves the busiest route without a group to the messages group by hand. */
async function assignByHand({ teamId, endpoint }: Team): Promise<string> {
  const db = createDb(env);
  const snapshot = await loadDecisions(db, teamId);
  const { state } = snapshot;
  const rows = BUSY_ROWS.map((row) => ({ ...row, endpoint }));
  const tree = await buildTree({ teamId, rules: [], state }, [{ id: endpoint, name: "" }], rows);
  const { id } = requirePresent(tree[0]?.ungrouped.apis[0], "an ungrouped route");
  changeDecisions(state, tree, { integrationId: endpoint, groupId: "/messages", routeIds: [id] });
  await saveDecisions(db, snapshot);
  return id;
}

it("claims once a day, caps the batch and sends no customer words", async () => {
  const team = await teamWithTraffic("review@example.com", BUSY_ROWS);
  const { payloads, model } = messagesModel();
  await team.review(1, model);
  await team.review(1, model);
  expect(payloads).toHaveLength(1);
  expect(payloads[0]).not.toMatch(/private|in_|tm_/);
  expect((await team.readState()).review).toMatchObject({ assigned: 12, status: "Capped" });
});

it("defers excess, preserves manual edits and skips unchanged work", async () => {
  const team = await teamWithTraffic("review-again@example.com", BUSY_ROWS);
  const { payloads, model } = messagesModel();
  await team.review(1, model);
  const id = await assignByHand(team);
  await team.review(2, async () => new Response(null, { status: 429 }));
  expect((await team.readState()).review.status).toBe("Failed");
  await team.review(3, model);
  expect((await team.readState()).review.assigned).toBe(1);
  await team.review(4, model);
  const state = await team.readState();
  expect(state.review.status).toBe("Skipped");
  expect(state.endpoints[team.endpoint]?.choices[id]?.source).toBe("Manual");
  expect(payloads).toHaveLength(2);
});

it("records a failed review without applying a partially valid route batch", async () => {
  const paths = ["/messages", "/inbox/send/alpha", "/inbox/send/beta"];
  const rows = paths.map((path) => discoveryRow(path));
  const team = await teamWithTraffic("invalid-routes@example.com", rows);
  const batches: unknown[][] = [];
  await team.review(1, async (_, init) => {
    batches.push(readReviewBatch(init?.body).items);
    return modelReply('{"matches":["/messages",42]}');
  });
  expect(batches).toHaveLength(1);
  expect(batches[0]).toHaveLength(2);
  const { review, endpoints } = await team.readState();
  expect(review).toMatchObject({ status: "Failed", assigned: 0, reviewed: 0 });
  expect(Object.values(endpoints[team.endpoint]?.choices ?? {})).toEqual([
    { groupId: "/messages", source: "Pattern" },
  ]);
});
