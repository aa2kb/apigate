import { describe, expect, it as bare, vi } from "vitest";

import { fakeProvider } from "../test/fake-provider";
import { readPreview } from "../test/read-preview";
import { readReply } from "../test/read-reply";
import { replyShapes } from "../test/reply-shapes";
import { request } from "../test/request";
import type { CredentialTeam } from "./credential-team";
import { dest, credentialTeam } from "./credential-team";
import { rules } from "./endpoint-rules";
import { header } from "./header-rule";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const json = (res: Response): Promise<unknown> => res.json();
const readConnectionId = async (res: Response): Promise<string> =>
  (await readReply(res, replyShapes.created)).id;

const TEST_SECRET = ["test", "secret", "value"].join("-");
async function createMaskedKey(ctx: CredentialTeam): Promise<string> {
  const created = await ctx.create({
    name: "Acme key",
    provider: "api_key",
    clientSecret: TEST_SECRET,
    providerConfig: { ...dest, headerName: "X-Acme-Key" },
  });
  expect(created.status).toBe(201);
  const connection = await json(created);
  const { id } = replyShapes.created.parse(connection);
  expect(connection).toMatchObject({
    provider: "api_key",
    status: "connected",
    hasClientSecret: true,
    clientSecretLength: null,
    allowedHost: "api.acme.test",
  });
  expect(JSON.stringify(connection)).not.toContain(TEST_SECRET);

  return id;
}
describe("endpoint customization: saved credentials", () => {
  it("signs requests with an API key header and never shows the secret", async ({ upstream }) => {
    const ctx = await credentialTeam();
    const id = await createMaskedKey(ctx);
    const target = await ctx.attach(id);
    expect(target.integration.authentication).toBe("api_key");
    upstream.answer = () => Response.json({ ok: true });
    // A caller can't supply the credential, and rules can't touch the header.
    const refused = await request(
      `/api/teams/${ctx.team.id}/integrations/${target.integration.id}`,
      {
        method: "PATCH",
        as: ctx.owner.as,
        json: { transform: rules({ request: { headers: [header("set", "x-acme-key", "evil")] } }) },
      },
    );
    expect(refused.status).toBe(400);
    const res = await request(`${target.router}/items`, {
      as: target.as,
      headers: { "x-acme-key": "caller-value" },
    });
    expect(res.status).toBe(200);
    expect(upstream.sent[0]?.headers["x-acme-key"]).toBe(TEST_SECRET);
    expect(
      JSON.stringify(
        await json(
          await request(`/api/teams/${ctx.team.id}/connections/${id}`, {
            as: ctx.owner.as,
          }),
        ),
      ),
    ).not.toContain(TEST_SECRET);

    // Rotating the key keeps it connected and takes effect at once.
    const rotated = await request(`/api/teams/${ctx.team.id}/connections/${id}`, {
      method: "PATCH",
      as: ctx.owner.as,
      json: { clientSecret: "sk-live-new" },
    });
    expect(await json(rotated)).toMatchObject({
      disconnected: false,
      connection: { status: "connected" },
    });
    await request(`${target.router}/items`, { as: target.as });
    expect(upstream.sent[1]?.headers["x-acme-key"]).toBe("sk-live-new");
  });
});

describe("endpoint customization: Authorization", () => {
  it("sends Bearer tokens and Basic credentials in Authorization", async ({ upstream }) => {
    const ctx = await credentialTeam();
    const bearer = await readConnectionId(
      await ctx.create({
        name: "Token",
        provider: "bearer",
        clientSecret: "tok_abc",
        providerConfig: dest,
      }),
    );
    const basic = await readConnectionId(
      await ctx.create({
        name: "Basic",
        provider: "basic",
        clientId: "jane",
        clientSecret: "pässword",
        providerConfig: dest,
      }),
    );
    upstream.answer = () => Response.json({ ok: true });
    const bearerTarget = await ctx.attach(bearer);
    const basicTarget = await ctx.attach(basic);
    expect(bearerTarget.integration.authentication).toBe("bearer");
    expect(basicTarget.integration.authentication).toBe("basic");
    await request(`${bearerTarget.router}/x`, { as: bearerTarget.as });
    await request(`${basicTarget.router}/x`, { as: basicTarget.as });
    expect(upstream.sent[0]?.headers.authorization).toBe("Bearer tok_abc");
    const decoded = new TextDecoder().decode(
      Uint8Array.from(
        atob(upstream.sent[1]?.headers.authorization?.replace("Basic ", "") ?? ""),
        (c) => c.codePointAt(0) ?? 0,
      ),
    );
    expect(decoded).toBe("jane:pässword");
    // Preview masks it.
    const preview = await readPreview(
      await request(
        `/api/teams/${ctx.team.id}/integrations/${basicTarget.integration.id}/transform-preview`,
        { method: "POST", as: ctx.owner.as, json: { direction: "request" } },
      ),
    );
    expect(preview.after.headers.authorization).toBe("Basic ********");
  });
});

describe("endpoint customization: credential scope", () => {
  it("scopes a credential to its destination and needs no sign-in", async () => {
    const ctx = await credentialTeam();
    const id = await readConnectionId(
      await ctx.create({
        name: "Token",
        provider: "bearer",
        clientSecret: "tok_abc",
        providerConfig: dest,
      }),
    );
    const wrongHost = await request(`/api/teams/${ctx.team.id}/integrations`, {
      method: "POST",
      as: ctx.owner.as,
      json: { upstreamUrl: "https://other.example.com/v1", connectionId: id },
    });
    expect(wrongHost.status).toBe(400);
    for (const action of ["authorize", "refresh", "disconnect", "test"]) {
      const res = await request(`/api/teams/${ctx.team.id}/connections/${id}/${action}`, {
        method: "POST",
        as: ctx.owner.as,
      });
      expect([action, res.status]).toEqual([action, 409]);
    }
    // Moving the credential to another host without a new secret is refused.
    const moved = await request(`/api/teams/${ctx.team.id}/connections/${id}`, {
      method: "PATCH",
      as: ctx.owner.as,
      json: { providerConfig: { apiBaseUrl: "https://elsewhere.example.com/v1" } },
    });
    expect(moved.status).toBe(400);
  });
});

describe("endpoint customization: credential requirements", () => {
  it("validates what each kind needs", async () => {
    const ctx = await credentialTeam();
    const key = { name: "k", provider: "api_key" };
    const secret = { clientSecret: "s" };
    const forbidden = { ...dest, headerName: "Authorization" };
    const missingSecret = { ...key, providerConfig: { ...dest, headerName: "X-Key" } };
    for (const input of [
      { ...key, ...secret, providerConfig: dest }, // no header name
      { ...key, ...secret, providerConfig: forbidden },
      missingSecret,
      { name: "k", ...secret, provider: "basic", providerConfig: dest }, // no user
      { name: "k", ...secret, provider: "bearer", providerConfig: {} }, // no destination
    ]) {
      expect((await ctx.create(input)).status).toBe(400);
    }
  });
});
