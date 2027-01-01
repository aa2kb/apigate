import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";

import { createDb } from "../../db/client";
import { addEndpoint, createKey, setupEndpoint } from "../test/endpoint";
import { request } from "../test/request";
import { reviewIdentity } from "./identity-review";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());
afterEach(() => vi.restoreAllMocks());

it("retains identity settings when a review contains non-integer votes", async () => {
  const ctx = await setupEndpoint("invalid-votes@example.com");
  const { integration } = await addEndpoint(ctx, { connectionId: null });
  const key = await createKey(ctx);
  const server = { namespace: "crm", keyId: key.record.id, overwritesClientInput: true };
  const rule = { kind: "person", automatic: true, fields: {}, server };
  const path = `/${ctx.team.id}/${integration.id}/api/router/users/1234`;
  const url = `/api/teams/${ctx.team.id}/integrations/${integration.id}/identity`;
  const { as } = ctx.owner;
  const saved = await request(url, { as, method: "PUT", json: { rule, revision: 0 } });
  expect(saved.status).toBe(200);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  for (let index = 0; index < 3; index++) {
    const headers = { "x-user-email": "profile@example.com" };
    const reply = await request(path, { as: `Bearer ${key.key}`, headers });
    expect(reply.status).toBe(200);
  }
  const content = '{"approved":[[0,"1"]]}';
  const model = vi.fn(async () => Response.json({ choices: [{ message: { content } }] }));
  await reviewIdentity(createDb(env), ctx.team.id, Date.now(), "fixture", model);
  expect(model).toHaveBeenCalledTimes(1);
  const result = await request(url, { as });
  expect(await result.json()).toMatchObject({ status: "AI unavailable", revision: 1, rule });
});
