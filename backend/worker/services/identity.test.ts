import { env } from "cloudflare:workers";
import { SignJWT, generateKeyPair, exportSPKI } from "jose";
import { afterEach, expect, it, vi } from "vitest";

import { createDb } from "../../db/client";
import { getCipher } from "../lib/cipher";
import { defaultGatewayId } from "../lib/ids";
import { detail as userDetailSchema } from "../schemas-identity";
import type { Rule } from "../schemas-identity";
import { addEndpoint, createKey, setupEndpoint } from "../test/endpoint";
import { readReviewBatch } from "../test/read-review-batch";
import { request } from "../test/request";
import type { Bindings } from "../types";
import { observeIdentity } from "./identity";
import { DAY, reviewIdentity, identityMaintenance } from "./identity-review";
import { listUsers, userDetail } from "./user-profiles";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());
afterEach(() => vi.restoreAllMocks());
const db = createDb(env);
const local = env as unknown as Bindings;
async function setup(name: string) {
  const ctx = await setupEndpoint(`${name}@example.com`);
  const teamId = ctx.team.id;
  const base = `/api/teams/${teamId}`;
  const as = ctx.owner.as;
  const add = async () => {
    const { integration } = await addEndpoint(ctx, { connectionId: null });
    return integration.id;
  };
  const endpointId = await add();
  const key = await createKey(ctx);
  const server = { namespace: "crm", keyId: key.record.id, overwritesClientInput: true as const };
  const config = (id: string) => `${base}/integrations/${id}/identity`;
  const edit = (id: string, rule: Rule, revision = 0) =>
    request(config(id), { as, method: "PUT", json: { rule, revision } });
  const rule: Rule = {
    automatic: false,
    server,
    kind: "person",
    fields: {
      id: { from: "header", path: "X-Subject" },
      email: { from: "query", path: "userEmail" },
    },
  };
  const list = async () => listUsers(db, await getCipher(local), teamId, {});
  const call = (id: string, headers: Record<string, string> = {}, suffix = "", json?: unknown) =>
    request(`/${teamId}/${id}/api/router/users/1234${suffix}`, {
      as: `Bearer ${key.key}`,
      headers: json
        ? {
            ...headers,
            "content-length": String(new TextEncoder().encode(JSON.stringify(json)).length),
          }
        : headers,
      method: json ? "POST" : "GET",
      json,
    });
  return { teamId, ctx, base, add, as, endpointId, key, rule, server, config, edit, list, call };
}
it("joins only verified users across endpoints and gateways, keeps field sources, isolates services, retention, status and erasure", async () => {
  const { teamId, base, as, add, endpointId, key, rule, edit, list, call, ctx } =
    await setup("profile");
  const second = await add();
  const next: Rule = {
    ...rule,
    fields: {
      id: { from: "body", path: "user.id" },
      firstName: { from: "body", path: "user.given" },
    },
  };
  expect((await edit(endpointId, rule)).status).toBe(200);
  expect((await edit(second, next)).status).toBe(200);
  const other = await createKey(ctx);
  const origin = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  const headers = { "X-Subject": "P-100" };
  await call(endpointId, {}, "?userEmail=none@example.com");
  await call(endpointId, { "X-Subject": "name@example.com" });
  const router = `/${teamId}/${endpointId}/api/router/users`;
  await request(router, { as: `Bearer ${other.key}`, headers });
  expect((await list()).users).toHaveLength(0);
  expect((await call(endpointId, headers, "?userEmail=test@example.com")).status).toBe(200);
  origin.mockResolvedValueOnce(new Response("busy", { status: 503 }));
  const body = { user: { id: "P-100", given: "Synthetic" } };
  expect((await call(second, {}, "", body)).status).toBe(503);
  const profiles = await list();
  expect(profiles.users).toHaveLength(1);
  const [p] = profiles.users;
  expect(p).toMatchObject({
    id: "P-100",
    email: "test@example.com",
    firstName: "Synthetic",
    lastName: "",
    displayName: "",
  });
  expect(p!.sources).toHaveLength(4);
  const url = `${base}/users/${p!.profileId}`;
  const response = await request(`${url}?errorsOnly=true`, { as });
  const detail = userDetailSchema.parse(await response.json());
  expect(detail).toMatchObject({
    requests: 2,
    endpoints: 2,
    errorRate: 50,
    activity: [{ status: 503, route: "POST /users/{id}" }],
  });
  expect(detail.trend.reduce((sum, point) => sum + point.count, 0)).toBe(2);
  const gatewayId = "gw_1234567890123456";
  const time = Date.now();
  const o = {
    endpointId,
    teamId,
    gatewayId,
    requestId: "synthetic",
    keyId: key.record.id,
    at: time - 2 * DAY,
    status: 200,
    ms: 42,
    path: "/private-string",
  };
  const req = new Request("https://example.org", { headers });
  for (let n = 0; n < 2; n++) await observeIdentity(db, local, o, req, null);
  const cipher = await getCipher(local);
  expect(
    (await listUsers(db, cipher, teamId, { gatewayId, integrationId: second })).users,
  ).toHaveLength(0);
  expect((await listUsers(db, cipher, teamId, { gatewayId, q: "Synthetic" })).users).toHaveLength(
    1,
  );
  expect((await userDetail(db, cipher, teamId, p!.profileId, {})).requests).toBe(3);
  expect((await userDetail(db, cipher, teamId, p!.profileId, { range: "24h" })).requests).toBe(2);
  expect((await edit(second, { ...rule, kind: "service" }, 1)).status).toBe(200);
  await call(second, headers);
  expect(
    (await edit(second, { ...rule, server: { ...rule.server!, namespace: "different" } }, 2))
      .status,
  ).toBe(200);
  await call(second, headers);
  expect((await list()).users).toHaveLength(3);
  expect((await request(`${base}/users`, { as, method: "PATCH", json: { days: 1 } })).status).toBe(
    200,
  );
  expect((await userDetail(db, cipher, teamId, p!.profileId, {})).requests).toBe(2);
  expect((await request(url, { as, method: "DELETE" })).status).toBe(200);
  expect((await request(url, { as })).status).toBe(404);
  expect((await list()).users).toHaveLength(2);
  await identityMaintenance(local, Math.floor(time / DAY) * DAY + 5 * DAY);
  expect((await list()).users).toHaveLength(0);
});
it("verifies issuer, subject, audience, expiration and signature without changing access", async () => {
  const { endpointId, call, edit, list, add } = await setup("claims");
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwt = {
    header: "X-Identity-Token",
    issuer: "https://issuer.example.org",
    audience: "reports",
    publicKey: await exportSPKI(publicKey),
  };
  const rule: Rule = { automatic: true, jwt, kind: "person", fields: {} };
  expect((await edit(endpointId, rule)).status).toBe(200);
  const second = await add();
  expect(
    (
      await edit(second, {
        ...rule,
        automatic: false,
        fields: {
          id: { from: "jwt", path: "sub" },
          lastName: { from: "jwt", path: "family_name" },
        },
      })
    ).status,
  ).toBe(200);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  const issue = (issuer = jwt.issuer, aud = jwt.audience, ttl = "2h", signer = privateKey) =>
    new SignJWT({ family_name: "Synthetic" })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(issuer)
      .setAudience(aud)
      .setSubject("1234")
      .setExpirationTime(ttl)
      .sign(signer);
  for (const value of [
    "malformed",
    await issue("https://other.example"),
    await issue(undefined, "wrong"),
    await issue(undefined, undefined, "-2h"),
    await issue(undefined, undefined, undefined, (await generateKeyPair("RS256")).privateKey),
  ]) {
    expect((await call(endpointId, { [jwt.header]: value })).status).toBe(200);
  }
  expect((await list()).users).toHaveLength(0);
  const valid = await issue();
  await call(endpointId, { [jwt.header]: valid });
  await call(second, { [jwt.header]: valid });
  expect((await list()).users).toMatchObject([{ id: "1234", lastName: "Synthetic" }]);
});
it("sanitizes daily independent reviews, won't infer trust or overwrite a concurrent edit, and rejects stale saves", async () => {
  const { teamId, endpointId, call, list, edit, rule, server, config, as, add } =
    await setup("review");
  const auto: Rule = { kind: "person", automatic: true, fields: {}, server };
  expect((await edit(endpointId, { ...rule, server: undefined })).status).toBe(400);
  expect(
    (await edit(endpointId, { ...rule, fields: { id: { from: "header", path: "Authorization" } } }))
      .status,
  ).toBe(400);
  expect((await edit(endpointId, auto)).status).toBe(200);
  const second = await add();
  expect((await edit(second, auto)).status).toBe(200);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  const raw = {
    "x-user-id": "privateValue",
    "x-password": "privateValue",
    "x-user-email": "privateValue@example.org",
  };
  for (let i = 0; i < 5; i++) {
    await call(endpointId, raw);
    await call(second, raw);
  }
  const time = Date.now();
  const ai = vi.fn(async (_url: unknown, _init?: RequestInit) => {
    expect((await edit(second, rule, 1)).status).toBe(200);
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ approved: [[0], [0]] }) } }],
    });
  });
  await reviewIdentity(db, teamId, time, "fixture", ai);
  await reviewIdentity(db, teamId, time, "fixture", ai);
  expect(ai).toHaveBeenCalledTimes(1);
  const input = ai.mock.calls[0]?.[1]?.body;
  if (typeof input !== "string") throw new TypeError("Missing identity review body");
  expect(input).toContain("x-user-id");
  for (const forbidden of ["privateValue", "password", teamId, endpointId, "Authorization"]) {
    expect(input).not.toContain(forbidden);
  }
  const configReply = await request(config(second), { as });
  expect(await configReply.json()).toHaveProperty("rule", rule);
  expect((await edit(second, auto, 1)).status).toBe(409);
  await call(endpointId, raw);
  await call(second, raw);
  expect((await list()).users).toMatchObject([{ id: "privateValue", scopes: [{ endpointId }] }]);
  expect(defaultGatewayId(teamId)).toBe((await list()).users[0]!.scopes[0]!.gatewayId);
});

it("isolates identical IDs in two teams and attributes calls on two real gateway hosts", async () => {
  const a = await setup("north-team");
  const b = await setup("south-team");
  expect((await a.edit(a.endpointId, b.rule)).status).toBe(400);
  expect((await b.edit(a.endpointId, b.rule)).status).toBe(404);
  for (const x of [a, b]) expect((await x.edit(x.endpointId, x.rule)).status).toBe(200);
  const as = a.as;
  const path = `${a.base}/gateways`;
  const added = await (
    await request(path, { method: "POST", as, json: { name: "Test Partner" } })
  ).json<{ id: string; host: string }>();
  expect(
    (
      await request(`${path}/${added.id}`, {
        method: "PATCH",
        as,
        json: { endpointIds: [a.endpointId], keyIds: [a.key.record.id] },
      })
    ).status,
  ).toBe(200);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  const headers = { "X-Subject": "123" };
  for (const x of [a, b]) await x.call(x.endpointId, headers);
  expect(
    (
      await request(`/${a.endpointId}/api/router/me`, {
        host: added.host,
        headers,
        as: `Bearer ${a.key.key}`,
      })
    ).status,
  ).toBe(200);
  const alice = (await a.list()).users[0];
  const bob = (await b.list()).users[0];
  expect(alice!.scopes).toHaveLength(2);
  expect(bob!.scopes).toHaveLength(1);
  expect(alice!.profileId).not.toEqual(bob!.profileId);
  expect(
    (await request(`${a.base}/users/${bob!.profileId}`, { as, method: "DELETE" })).status,
  ).toBe(404);
  expect((await b.list()).users).toHaveLength(1);
  expect(
    (
      await request(`${a.base}/integrations/${a.endpointId}`, {
        as,
        method: "PATCH",
        json: { logRequests: false },
      })
    ).status,
  ).toBe(200);
  expect((await a.call(a.endpointId, { "X-Subject": "other" })).status).toBe(200);
  expect((await a.list()).users).toHaveLength(1);
});

it("caps the daily batch at eight endpoints and keeps competing stable IDs unidentified even if AI votes yes", async () => {
  const { teamId, add, endpointId, call, edit, list, server } = await setup("limited");
  const ids = [endpointId];
  for (let i = 0; i < 8; i++) ids.push(await add());
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  for (const id of ids) {
    const edited = await edit(id, { kind: "person", automatic: true, fields: {}, server });
    expect(edited.status).toBe(200);
    for (let n = 0; n < 5; n++) await call(id, { "x-user-id": "trusted-user" }, "?userId=other");
  }
  const ai = vi.fn(async (_url: unknown, _init?: RequestInit) =>
    Response.json({
      choices: [
        { message: { content: JSON.stringify({ approved: ids.slice(0, 8).map(() => [0, 1]) }) } },
      ],
    }),
  );
  await reviewIdentity(db, teamId, Date.now(), "fixture", ai);
  expect(readReviewBatch(ai.mock.calls[0]?.[1]?.body).items).toHaveLength(8);
  for (const id of ids) await call(id, { "x-user-id": "trusted-user" });
  expect((await list()).users).toHaveLength(0);
});
