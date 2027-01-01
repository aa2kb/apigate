import { afterEach, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

import { defaultGatewayId } from "../../lib/ids";
import type { Rule } from "../../schemas-identity";
import { createIdentityTeam } from "../../test/identity-team";
import type { IdentityTeam } from "../../test/identity-team";
import { readReviewBatch } from "../../test/read-review-batch";
import { request } from "../../test/request";
import { reviewIdentity } from "./review-identity";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
afterEach(() => vi.restoreAllMocks());

const key = "fixture";

const automaticRule = ({ rule }: IdentityTeam): Rule => ({
  kind: "person",
  automatic: true,
  fields: {},
  server: rule.server,
});

const answer = (content: string): Response =>
  Response.json({ choices: [{ message: { content } }] });

/** An AI that gives this answer, after doing what the test wants to happen during the review. */
function createReviewer(content: string, duringReview?: () => Promise<void>): Mock<typeof fetch> {
  return vi.fn<typeof fetch>(async () => {
    await duringReview?.();
    return answer(content);
  });
}

it("retains identity settings when a review contains non-integer votes", async () => {
  const team = await createIdentityTeam("invalid-votes");
  const { endpointId, as, teamId, source } = team;
  const rule = automaticRule(team);
  expect((await team.saveRule(endpointId, rule)).status).toBe(200);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  for (let index = 0; index < 3; index++) {
    const headers = { "x-user-email": "profile@example.com" };
    expect((await team.callEndpoint(endpointId, { headers })).status).toBe(200);
  }
  const fetcher = createReviewer('{"approved":[[0,"1"]]}');
  await reviewIdentity(source.db, Date.now(), { teamId, key, fetcher });
  expect(fetcher).toHaveBeenCalledTimes(1);
  const result = await request(team.identityUrl(endpointId), { as });
  expect(await result.json()).toMatchObject({ status: "AI unavailable", revision: 1, rule });
});

it("refuses a rule without a trusted source and one that maps a credential", async () => {
  const { endpointId, rule, saveRule } = await createIdentityTeam("refused-rules");
  expect((await saveRule(endpointId, { ...rule, server: undefined })).status).toBe(400);
  const fields: Rule["fields"] = { id: { from: "header", path: "Authorization" } };
  expect((await saveRule(endpointId, { ...rule, fields })).status).toBe(400);
});

it("sanitizes daily independent reviews, won't infer trust or overwrite a concurrent edit, and rejects stale saves", async () => {
  const team = await createIdentityTeam("review");
  const { teamId, endpointId, rule, source, saveRule, callEndpoint } = team;
  const automatic = automaticRule(team);
  const second = await team.createEndpoint();
  const endpoints = [endpointId, second];
  for (const id of endpoints) expect((await saveRule(id, automatic)).status).toBe(200);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  const headers = {
    "x-user-id": "privateValue",
    "x-password": "privateValue",
    "x-user-email": "privateValue@example.org",
  };
  for (let count = 0; count < 5; count++) {
    for (const id of endpoints) await callEndpoint(id, { headers });
  }
  const time = Date.now();
  const fetcher = createReviewer('{"approved":[[0],[0]]}', async () => {
    expect((await saveRule(second, rule, 1)).status).toBe(200);
  });
  await reviewIdentity(source.db, time, { teamId, key, fetcher });
  await reviewIdentity(source.db, time, { teamId, key, fetcher });
  expect(fetcher).toHaveBeenCalledTimes(1);
  const sent = fetcher.mock.calls[0]?.[1]?.body;
  if (typeof sent !== "string") throw new TypeError("Missing identity review body");
  expect(sent).toContain("x-user-id");
  for (const secret of ["privateValue", "password", teamId, endpointId, "Authorization"]) {
    expect(sent).not.toContain(secret);
  }
  const saved = await request(team.identityUrl(second), { as: team.as });
  expect(await saved.json()).toHaveProperty("rule", rule);
  expect((await saveRule(second, automatic, 1)).status).toBe(409);
  for (const id of endpoints) await callEndpoint(id, { headers });
  const scopes = [{ endpointId, gatewayId: defaultGatewayId(teamId) }];
  expect(await team.listTeamUsers()).toMatchObject([{ id: "privateValue", scopes }]);
});

it("caps the daily batch at eight endpoints and keeps competing stable IDs unidentified even if AI votes yes", async () => {
  const team = await createIdentityTeam("limited");
  const { teamId, source, callEndpoint } = team;
  const ids = [team.endpointId];
  for (let count = 0; count < 8; count++) ids.push(await team.createEndpoint());
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  const headers = { "x-user-id": "trusted-user" };
  for (const id of ids) {
    expect((await team.saveRule(id, automaticRule(team))).status).toBe(200);
    for (let count = 0; count < 5; count++) {
      await callEndpoint(id, { headers, suffix: "?userId=other" });
    }
  }
  const fetcher = createReviewer(JSON.stringify({ approved: ids.slice(0, 8).map(() => [0, 1]) }));
  await reviewIdentity(source.db, Date.now(), { teamId, key, fetcher });
  expect(readReviewBatch(fetcher.mock.calls[0]?.[1]?.body).items).toHaveLength(8);
  for (const id of ids) await callEndpoint(id, { headers });
  expect(await team.listTeamUsers()).toHaveLength(0);
});
