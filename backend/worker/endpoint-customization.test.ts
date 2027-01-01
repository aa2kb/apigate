import { describe, expect, it as bare, vi } from "vitest";

import { ErrorSchema, IntegrationSchema, TransformPreviewSchema } from "./schemas";
import { connectedEndpoint, createKey } from "./test/endpoint";
import { fakeProvider } from "./test/fake-provider";
import { readReply } from "./test/read-reply";
import { replyShapes } from "./test/reply-shapes";
import { request } from "./test/request";
import { uniqueEmail } from "./test/unique-email";

vi.mock("./email/send", async () => (await import("./test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const PLAIN_TEXT = { headers: { "content-type": "text/plain" } };

const json = (res: Response): Promise<unknown> => res.json();
const readPreview = (res: Response): Promise<ReturnType<typeof TransformPreviewSchema.parse>> =>
  readReply(res, TransformPreviewSchema);
const readConnectionId = async (res: Response): Promise<string> =>
  (await readReply(res, replyShapes.created)).id;

const TEST_SECRET = ["test", "secret", "value"].join("-");
const header = (
  action: "set" | "remove",
  name: string,
  value = "",
  source: "custom" | "id" | "time" = "custom",
) => ({ action, name, value, source });
const rule = (
  action: "replace" | "append" | "create",
  path: string,
  value = "",
  source: "custom" | "id" | "time" = "custom",
) => ({ action, path, value, source });
const rules = (t: {
  request?: { headers?: unknown[]; body?: unknown[] };
  response?: { headers?: unknown[]; body?: unknown[] };
}) => ({
  request: { headers: t.request?.headers ?? [], body: t.request?.body ?? [] },
  response: { headers: t.response?.headers ?? [], body: t.response?.body ?? [] },
});

async function endpoint() {
  const ctx = await connectedEndpoint(uniqueEmail("custom"));
  const { key } = await createKey(ctx, ctx.integration.id);
  const router = `/${ctx.team.id}/${ctx.integration.id}/api/router`;
  const save = async (transform: unknown): Promise<Response> =>
    request(ctx.ebase, { method: "PATCH", as: ctx.owner.as, json: { transform } });
  return { ...ctx, router, as: `Bearer ${key}`, save };
}

const jsonPost = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

describe("endpoint customization: rules in the gateway", () => {
  it("rewrites the request and the response with one request ID", async ({ upstream }) => {
    const ctx = await endpoint();
    const saved = await ctx.save(
      rules({
        request: {
          headers: [
            header("set", "X-Region", "us-east"),
            header("remove", "X-Internal-Debug"),
            header("set", "X-Request-ID", "", "id"),
            header("set", "X-Sent-At", "", "time"),
          ],
          body: [
            rule("replace", "region", '"us-east"'),
            rule("append", "tags", '"sync"'),
            rule("create", "metadata.requestId", "", "id"),
            rule("create", "metadata.sentAt", "", "time"),
            rule("create", "metadata.priority", "5"),
          ],
        },
        response: {
          headers: [
            header("set", "X-Served-By", "apigate"),
            header("remove", "X-Origin-Debug"),
            header("set", "X-Request-ID", "", "id"),
          ],
          body: [
            rule("create", "requestId", "", "id"),
            rule("append", "tags", '"filtered"'),
            rule("replace", "status", '"ok"'),
          ],
        },
      }),
    );
    expect(saved.status).toBe(200);
    upstream.answer = () =>
      Response.json(
        { status: "available", tags: ["stock"] },
        { headers: { "x-origin-debug": "trace", "x-upstream": "acme" } },
      );

    const res = await request(`${ctx.router}/stock`, {
      as: ctx.as,
      ...jsonPost({ region: "eu", tags: ["inventory"], metadata: {} }),
      headers: { "content-type": "application/json", "x-region": "eu", "x-internal-debug": "1" },
    });
    expect(res.status).toBe(200);
    const id = res.headers.get("x-gateway-request-id")!;

    const sent = upstream.sent[0]!;
    expect(sent.headers["x-region"]).toBe("us-east");
    expect(sent.headers["x-internal-debug"]).toBeUndefined();
    expect(sent.headers["x-request-id"]).toBe(id);
    expect(sent.headers["x-sent-at"]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    const sentBody: unknown = await sent.request.json();
    expect(sentBody).toMatchObject({
      region: "us-east",
      tags: ["inventory", "sync"],
      metadata: { requestId: id, priority: 5 },
    });
    expect(sentBody).toHaveProperty("metadata.sentAt", sent.headers["x-sent-at"]);
    expect(sent.headers.authorization).toBe(`Bearer ${upstream.state.access}`);

    expect(res.headers.get("x-served-by")).toBe("apigate");
    expect(res.headers.get("x-origin-debug")).toBeNull();
    expect(res.headers.get("x-upstream")).toBe("acme");
    expect(res.headers.get("x-request-id")).toBe(id);
    expect(await json(res)).toEqual({ status: "ok", tags: ["stock", "filtered"], requestId: id });
  });

  it("leaves non-JSON bodies, skipped rules and gateway errors alone", async ({ upstream }) => {
    const ctx = await endpoint();
    await ctx.save(
      rules({
        request: { body: [rule("create", "a", "1")] },
        response: { headers: [header("set", "X-Always", "yes")], body: [rule("create", "a", "1")] },
      }),
    );
    upstream.answer = () => new Response("plain text", PLAIN_TEXT);
    const res = await request(`${ctx.router}/text`, {
      as: ctx.as,
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "hello",
    });
    expect(await upstream.sent[0]!.request.text()).toBe("hello");
    expect(await res.text()).toBe("plain text");
    expect(res.headers.get("x-always")).toBe("yes");

    // Invalid JSON with a JSON content type is sent as it came.
    const bad = await request(`${ctx.router}/text`, {
      as: ctx.as,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    expect(bad.status).toBe(200);
    expect(await upstream.sent[1]!.request.text()).toBe("{not json");

    // A rule that doesn't apply (key exists) is skipped, the call still goes through.
    upstream.answer = () => Response.json({ a: 0 });
    const kept = await request(`${ctx.router}/x`, { as: ctx.as });
    expect(await json(kept)).toEqual({ a: 0 });

    // Gateway errors are not the origin's response: no rules apply.
    const denied = await request(`${ctx.router}/x`, { headers: { "x-gateway-key": "sgw_wrong" } });
    expect(denied.status).toBe(401);
    expect(denied.headers.get("x-always")).toBeNull();
  });

  it("keeps the credential out of reach of rules", async () => {
    const ctx = await endpoint();
    for (const name of [
      "Authorization",
      "x-gateway-key",
      "X-CLIENT-ID",
      "Host",
      "cf-ray",
      "x-gateway-request-id",
    ]) {
      const res = await ctx.save(rules({ request: { headers: [header("set", name, "x")] } }));
      expect([name, res.status]).toEqual([name, 400]);
    }
    const res = await ctx.save(
      rules({
        response: {
          headers: [
            header("set", "Set-Cookie", "a=b"),
            header("set", "Access-Control-Allow-Origin", "*"),
          ],
        },
      }),
    );
    expect(res.status).toBe(400);
    expect((await readReply(res, ErrorSchema)).error.message).toMatch(/protected/);
  });

  it("refuses bad rules with a clear message", async () => {
    const ctx = await endpoint();
    const bad = async (transform: unknown): Promise<string> => {
      const res = await ctx.save(transform);
      expect(res.status).toBe(400);
      return (await readReply(res, ErrorSchema)).error.message;
    };
    expect(await bad(rules({ request: { body: [rule("create", "a..b", "1")] } }))).toMatch(
      /not a valid JSON path/,
    );
    expect(await bad(rules({ request: { body: [rule("create", "a", "hello")] } }))).toMatch(
      /not valid JSON/,
    );
    expect(await bad(rules({ request: { body: [rule("create", "__proto__.x", "1")] } }))).toMatch(
      /not a valid JSON path/,
    );
    expect(
      await bad(
        rules({ response: { headers: [header("set", "X-A", "1"), header("remove", "x-a")] } }),
      ),
    ).toMatch(/more than one rule/);
    expect(await bad(rules({ response: { headers: [header("set", "X-A", "")] } }))).toMatch(
      /needs a value/,
    );
    // Nothing was saved.
    const shown = await json(await request(ctx.ebase, { as: ctx.owner.as }));
    expect(shown).toHaveProperty("transform", rules({}));
  });
});

describe("endpoint customization: preview", () => {
  it("previews a draft with a masked credential and one request ID", async ({ upstream }) => {
    const ctx = await endpoint();
    const draft = rules({
      request: {
        headers: [header("set", "X-Request-ID", "", "id")],
        body: [rule("create", "metadata.requestId", "", "id"), rule("replace", "missing", "1")],
      },
    });
    const res = await request(`${ctx.ebase}/transform-preview`, {
      method: "POST",
      as: ctx.owner.as,
      json: { direction: "request", transform: draft },
    });
    expect(res.status).toBe(200);
    const raw = await json(res);
    const view = TransformPreviewSchema.parse(raw);
    expect(view.after.headers["x-request-id"]).toBe(view.requestId);
    expect(view.after.headers["x-gateway-key"]).toBeUndefined();
    expect(view.before.headers["x-gateway-key"]).toBeDefined();
    expect(view.after.headers.authorization).toBe("Bearer ********");
    if (view.after.body === null) throw new Error("Missing preview body");
    expect(JSON.parse(view.after.body)).toHaveProperty("metadata.requestId", view.requestId);
    expect(view.results.body.map((item) => item.status)).toEqual(["applied", "skipped"]);
    expect(JSON.stringify(raw)).not.toContain(upstream.state.access);
    expect(upstream.sent).toEqual([]); // no request went to the origin

    const answer = await readPreview(
      await request(`${ctx.ebase}/transform-preview`, {
        method: "POST",
        as: ctx.owner.as,
        json: {
          direction: "response",
          requestId: view.requestId,
          transform: rules({ response: { headers: [header("set", "X-Request-ID", "", "id")] } }),
        },
      }),
    );
    expect(answer.after.headers["x-request-id"]).toBe(view.requestId);
  });

  it("reports invalid draft rules instead of failing, and previews saved rules by default", async () => {
    const ctx = await endpoint();
    const draft = rules({
      request: { headers: [header("set", "Authorization", "x"), header("set", "X-Ok", "1")] },
    });
    const view = await readPreview(
      await request(`${ctx.ebase}/transform-preview`, {
        method: "POST",
        as: ctx.owner.as,
        json: { direction: "request", transform: draft },
      }),
    );
    expect(view.issues).toHaveLength(1);
    expect(view.after.headers["x-ok"]).toBe("1");
    expect(view.results.headers[0]?.status).toBe("skipped");
    await ctx.save(rules({ response: { headers: [header("set", "X-Saved", "yes")] } }));
    const saved = await readPreview(
      await request(`${ctx.ebase}/transform-preview`, {
        method: "POST",
        as: ctx.owner.as,
        json: { direction: "response" },
      }),
    );
    expect(saved.after.headers["x-saved"]).toBe("yes");
  });

  it("is not available to people outside the team", async () => {
    const ctx = await endpoint();
    const other = await endpoint();
    const res = await request(`${ctx.ebase}/transform-preview`, {
      method: "POST",
      as: other.owner.as,
      json: { direction: "request" },
    });
    expect([403, 404]).toContain(res.status);
  });
});

describe("endpoint customization: saved credentials", () => {
  const dest = { apiBaseUrl: "https://api.acme.test/v1" };

  async function team() {
    const ctx = await endpoint();
    const create = async (json: Record<string, unknown>): Promise<Response> =>
      request(`/api/teams/${ctx.team.id}/connections`, { method: "POST", as: ctx.owner.as, json });
    const attach = async (connectionId: string, extra: Record<string, unknown> = {}) => {
      const res = await request(`/api/teams/${ctx.team.id}/integrations`, {
        method: "POST",
        as: ctx.owner.as,
        json: { upstreamUrl: dest.apiBaseUrl, connectionId, ...extra },
      });
      expect(res.status).toBe(201);
      const integration = await readReply(res, IntegrationSchema);
      const { key } = await createKey(ctx, integration.id);
      return {
        integration,
        router: `/${ctx.team.id}/${integration.id}/api/router`,
        as: `Bearer ${key}`,
      };
    };
    return { ...ctx, create, attach };
  }

  it("signs requests with an API key header and never shows the secret", async ({ upstream }) => {
    const ctx = await team();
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
    expect(upstream.sent[0]!.headers["x-acme-key"]).toBe(TEST_SECRET);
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
    expect(upstream.sent[1]!.headers["x-acme-key"]).toBe("sk-live-new");
  });

  it("sends Bearer tokens and Basic credentials in Authorization", async ({ upstream }) => {
    const ctx = await team();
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
    const a = await ctx.attach(bearer);
    const b = await ctx.attach(basic);
    expect(a.integration.authentication).toBe("bearer");
    expect(b.integration.authentication).toBe("basic");
    await request(`${a.router}/x`, { as: a.as });
    await request(`${b.router}/x`, { as: b.as });
    expect(upstream.sent[0]!.headers.authorization).toBe("Bearer tok_abc");
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(upstream.sent[1]!.headers.authorization!.replace("Basic ", "")), (c) =>
        c.charCodeAt(0),
      ),
    );
    expect(decoded).toBe("jane:pässword");
    // Preview masks it.
    const preview = await readPreview(
      await request(
        `/api/teams/${ctx.team.id}/integrations/${b.integration.id}/transform-preview`,
        { method: "POST", as: ctx.owner.as, json: { direction: "request" } },
      ),
    );
    expect(preview.after.headers.authorization).toBe("Basic ********");
  });

  it("scopes a credential to its destination and needs no sign-in", async () => {
    const ctx = await team();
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

  it("validates what each kind needs", async () => {
    const ctx = await team();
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
