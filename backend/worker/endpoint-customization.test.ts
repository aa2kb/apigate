import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { connectedEndpoint, createKey } from "./test/endpoint";
import { createFakeOAuthApi } from "./test/fake-oauth-api";
import { request } from "./test/request";

vi.mock("./email/send", async () => (await import("./test/fake-email")).fakeEmailModule());

const json = async (res: Response) => (await res.json()) as any;
let n = 0;
let upstream: ReturnType<typeof createFakeOAuthApi>;
let apiAnswer: ((req: Request) => Response | Promise<Response>) | null;
/** What the origin received. */
let received: { headers: Record<string, string>; body: string; url: string }[];

beforeEach(() => {
  upstream = createFakeOAuthApi();
  apiAnswer = null;
  received = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = new Request(input, init);
    if (apiAnswer && req.url.startsWith("https://api.acme.test")) {
      received.push({
        headers: Object.fromEntries(req.headers),
        body: await req.clone().text(),
        url: req.url,
      });
      return apiAnswer(req);
    }
    return upstream.handle(req);
  });
});
afterEach(() => vi.restoreAllMocks());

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
  const ctx = await connectedEndpoint(`custom${++n}@example.com`);
  const { key } = await createKey(ctx, ctx.integration.id);
  const router = `/${ctx.team.id}/${ctx.integration.id}/api/router`;
  const save = async (transform: unknown) =>
    request(ctx.ebase, { method: "PATCH", as: ctx.owner.as, json: { transform } });
  return { ...ctx, router, as: `Bearer ${key as string}`, save };
}

const jsonPost = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

describe("endpoint customization: rules in the gateway", () => {
  it("rewrites the request to the origin and the response to the caller with one request ID", async () => {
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
    apiAnswer = () =>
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

    const sent = received[0]!;
    expect(sent.headers["x-region"]).toBe("us-east");
    expect(sent.headers["x-internal-debug"]).toBeUndefined();
    expect(sent.headers["x-request-id"]).toBe(id);
    expect(sent.headers["x-sent-at"]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    const sentBody = JSON.parse(sent.body);
    expect(sentBody).toMatchObject({
      region: "us-east",
      tags: ["inventory", "sync"],
      metadata: { requestId: id, priority: 5 },
    });
    expect(sentBody.metadata.sentAt).toBe(sent.headers["x-sent-at"]);
    expect(sent.headers.authorization).toBe(`Bearer ${upstream.state.access}`);

    expect(res.headers.get("x-served-by")).toBe("apigate");
    expect(res.headers.get("x-origin-debug")).toBeNull();
    expect(res.headers.get("x-upstream")).toBe("acme");
    expect(res.headers.get("x-request-id")).toBe(id);
    expect(await json(res)).toEqual({ status: "ok", tags: ["stock", "filtered"], requestId: id });
  });

  it("passes non-JSON bodies and skipped rules through unchanged, and leaves gateway errors alone", async () => {
    const ctx = await endpoint();
    await ctx.save(
      rules({
        request: { body: [rule("create", "a", "1")] },
        response: { headers: [header("set", "X-Always", "yes")], body: [rule("create", "a", "1")] },
      }),
    );
    apiAnswer = () => new Response("plain text", { headers: { "content-type": "text/plain" } });
    const res = await request(`${ctx.router}/text`, {
      as: ctx.as,
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "hello",
    });
    expect(received[0]!.body).toBe("hello");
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
    expect(received[1]!.body).toBe("{not json");

    // A rule that doesn't apply (key exists) is skipped, the call still goes through.
    apiAnswer = () => Response.json({ a: 0 });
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
    expect((await json(res)).error.message).toMatch(/protected/);
  });

  it("refuses bad rules with a clear message", async () => {
    const ctx = await endpoint();
    const bad = async (transform: unknown) => {
      const res = await ctx.save(transform);
      expect(res.status).toBe(400);
      return (await json(res)).error.message as string;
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
    expect(shown.transform).toEqual(rules({}));
  });
});

describe("endpoint customization: preview", () => {
  it("shows before and after for a draft, masks the credential, shares the request ID", async () => {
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
    const view = await json(res);
    expect(view.after.headers["x-request-id"]).toBe(view.requestId);
    expect(view.after.headers["x-gateway-key"]).toBeUndefined();
    expect(view.before.headers["x-gateway-key"]).toBeDefined();
    expect(view.after.headers.authorization).toBe("Bearer ********");
    expect(JSON.parse(view.after.body).metadata.requestId).toBe(view.requestId);
    expect(view.results.body.map((r: any) => r.status)).toEqual(["applied", "skipped"]);
    expect(JSON.stringify(view)).not.toContain(upstream.state.access);
    expect(received).toEqual([]); // no request went to the origin

    const answer = await json(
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
    const view = await json(
      await request(`${ctx.ebase}/transform-preview`, {
        method: "POST",
        as: ctx.owner.as,
        json: { direction: "request", transform: draft },
      }),
    );
    expect(view.issues).toHaveLength(1);
    expect(view.after.headers["x-ok"]).toBe("1");
    expect(view.results.headers[0].status).toBe("skipped");
    await ctx.save(rules({ response: { headers: [header("set", "X-Saved", "yes")] } }));
    const saved = await json(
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
    const create = async (json: Record<string, unknown>) =>
      request(`/api/teams/${ctx.team.id}/connections`, { method: "POST", as: ctx.owner.as, json });
    const attach = async (connectionId: string, extra: Record<string, unknown> = {}) => {
      const res = await request(`/api/teams/${ctx.team.id}/integrations`, {
        method: "POST",
        as: ctx.owner.as,
        json: { upstreamUrl: dest.apiBaseUrl, connectionId, ...extra },
      });
      expect(res.status).toBe(201);
      const integration = await json(res);
      const { key } = await createKey(ctx, integration.id);
      return {
        integration,
        router: `/${ctx.team.id}/${integration.id}/api/router`,
        as: `Bearer ${key as string}`,
      };
    };
    return { ...ctx, create, attach };
  }

  it("signs requests with an API key in a custom header and never shows the secret", async () => {
    const ctx = await team();
    const created = await ctx.create({
      name: "Acme key",
      provider: "api_key",
      clientSecret: TEST_SECRET,
      providerConfig: { ...dest, headerName: "X-Acme-Key" },
    });
    expect(created.status).toBe(201);
    const connection = await json(created);
    expect(connection).toMatchObject({
      provider: "api_key",
      status: "connected",
      hasClientSecret: true,
      clientSecretLength: null,
      allowedHost: "api.acme.test",
    });
    expect(JSON.stringify(connection)).not.toContain(TEST_SECRET);

    const target = await ctx.attach(connection.id);
    expect(target.integration.authentication).toBe("api_key");
    apiAnswer = () => Response.json({ ok: true });
    // A caller can't supply the credential, and rules can't touch the header.
    const refused = await request(
      target.integration && `/api/teams/${ctx.team.id}/integrations/${target.integration.id}`,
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
    expect(received[0]!.headers["x-acme-key"]).toBe(TEST_SECRET);
    expect(
      JSON.stringify(
        await json(
          await request(`/api/teams/${ctx.team.id}/connections/${connection.id}`, {
            as: ctx.owner.as,
          }),
        ),
      ),
    ).not.toContain(TEST_SECRET);

    // Rotating the key keeps it connected and takes effect at once.
    const rotated = await request(`/api/teams/${ctx.team.id}/connections/${connection.id}`, {
      method: "PATCH",
      as: ctx.owner.as,
      json: { clientSecret: "sk-live-new" },
    });
    expect(await json(rotated)).toMatchObject({
      disconnected: false,
      connection: { status: "connected" },
    });
    await request(`${target.router}/items`, { as: target.as });
    expect(received[1]!.headers["x-acme-key"]).toBe("sk-live-new");
  });

  it("sends Bearer tokens and Basic credentials in Authorization", async () => {
    const ctx = await team();
    const bearer = await json(
      await ctx.create({
        name: "Token",
        provider: "bearer",
        clientSecret: "tok_abc",
        providerConfig: dest,
      }),
    );
    const basic = await json(
      await ctx.create({
        name: "Basic",
        provider: "basic",
        clientId: "jane",
        clientSecret: "pässword",
        providerConfig: dest,
      }),
    );
    apiAnswer = () => Response.json({ ok: true });
    const a = await ctx.attach(bearer.id);
    const b = await ctx.attach(basic.id);
    expect(a.integration.authentication).toBe("bearer");
    expect(b.integration.authentication).toBe("basic");
    await request(`${a.router}/x`, { as: a.as });
    await request(`${b.router}/x`, { as: b.as });
    expect(received[0]!.headers.authorization).toBe("Bearer tok_abc");
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(received[1]!.headers.authorization!.replace("Basic ", "")), (c) =>
        c.charCodeAt(0),
      ),
    );
    expect(decoded).toBe("jane:pässword");
    // Preview masks it.
    const preview = await json(
      await request(
        `/api/teams/${ctx.team.id}/integrations/${b.integration.id}/transform-preview`,
        { method: "POST", as: ctx.owner.as, json: { direction: "request" } },
      ),
    );
    expect(preview.after.headers.authorization).toBe("Basic ********");
  });

  it("scopes a credential to its destination and needs no sign-in", async () => {
    const ctx = await team();
    const connection = await json(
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
      json: { upstreamUrl: "https://other.example.com/v1", connectionId: connection.id },
    });
    expect(wrongHost.status).toBe(400);
    for (const action of ["authorize", "refresh", "disconnect", "test"]) {
      const res = await request(
        `/api/teams/${ctx.team.id}/connections/${connection.id}/${action}`,
        { method: "POST", as: ctx.owner.as },
      );
      expect([action, res.status]).toEqual([action, 409]);
    }
    // Moving the credential to another host without a new secret is refused.
    const moved = await request(`/api/teams/${ctx.team.id}/connections/${connection.id}`, {
      method: "PATCH",
      as: ctx.owner.as,
      json: { providerConfig: { apiBaseUrl: "https://elsewhere.example.com/v1" } },
    });
    expect(moved.status).toBe(400);
  });

  it("validates what each kind needs", async () => {
    const ctx = await team();
    expect(
      (
        await ctx.create({
          name: "k",
          provider: "api_key",
          clientSecret: "s",
          providerConfig: dest,
        })
      ).status,
    ).toBe(400); // no header name
    expect(
      (
        await ctx.create({
          name: "k",
          provider: "api_key",
          clientSecret: "s",
          providerConfig: { ...dest, headerName: "Authorization" },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await ctx.create({
          name: "k",
          provider: "api_key",
          providerConfig: { ...dest, headerName: "X-Key" },
        })
      ).status,
    ).toBe(400); // no secret
    expect(
      (await ctx.create({ name: "k", provider: "basic", clientSecret: "s", providerConfig: dest }))
        .status,
    ).toBe(400); // no user
    expect(
      (await ctx.create({ name: "k", provider: "bearer", clientSecret: "s", providerConfig: {} }))
        .status,
    ).toBe(400); // no destination
  });
});
