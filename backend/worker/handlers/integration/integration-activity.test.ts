import { expect, it as bare, vi } from "vitest";
import { z } from "zod";

import { addEndpoint, connect, createKey, fill } from "../../test/endpoint";
import { fakeProvider } from "../../test/fake-provider";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { connectionTeam, activity } from "../test/connection-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const sectionReply = z.record(z.string(), z.unknown());
it("lists a team's events for members, per integration, with paging", async () => {
  const ctx = await connectionTeam();
  await fill(ctx);
  await connect(ctx);
  const mineEndpoint = await addEndpoint(ctx);
  const other = (
    await addEndpoint(ctx, {
      name: "Other",
      upstreamUrl: "https://other.acme.test/v1",
      connectionId: null,
    })
  ).integration;
  await createKey(ctx, mineEndpoint.integration.id);

  const all = await activity(ctx);
  expect(all.events.map((event) => event.action)).toEqual([
    "key.created",
    "integration.created",
    "integration.created",
    "connection.connected",
    "connection.updated",
    "connection.created",
    "team.created",
  ]);
  const mine = await activity(ctx, `?integrationId=${mineEndpoint.integration.id}`);
  const actions = mine.events.map((event) => event.action);
  expect(actions).toEqual(["key.created", "integration.created"]);
  expect(mine.events.every((event) => event.integrationName === "v1")).toBe(true);
  expect((await activity(ctx, `?integrationId=${other.id}`)).events).toHaveLength(1);

  const first = await activity(ctx, "?limit=2");
  expect(first.events).toHaveLength(2);
  expect(first.nextBefore).toBe(first.events[1]?.createdAt);
  expect((await activity(ctx, "?limit=100")).nextBefore).toBeNull();
  expect(
    (await request(`/api/teams/${ctx.team.id}/activity?integrationId=nope`, { as: ctx.owner.as }))
      .status,
  ).toBe(400);
});

it("serves the OpenAPI document with every route", async () => {
  const response = await request("/api/openapi.json");
  const doc = await readReply(response, z.object({ paths: sectionReply }));
  const paths = Object.keys(doc.paths);
  expect(paths).toContain("/api/teams/{teamId}/connections/{connectionId}/authorize");
  expect(paths).toContain("/{teamId}/{integrationId}/api/router/{path}");
  expect(paths).toContain("/{teamId}/{connectionId}/api/callback");
});
