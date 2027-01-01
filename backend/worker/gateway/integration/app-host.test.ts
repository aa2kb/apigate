/** The web app on its own host (app.apigate.dev) while the API, callback and router stay on PUBLIC_URL. */
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createDb } from "../../../db/client";
import { authorize, fill, setupEndpoint } from "../../test/endpoint";
import { sentEmails } from "../../test/fake-email";
import { createFakeOAuthApi } from "../../test/fake-oauth-api";
import { FELL_THROUGH, request } from "../../test/request";
import { blockedDomains } from "../blocked-domains";
import { resolveHost } from "../resolve-host";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const APP_HOST = "app.localhost";
const APP_URL = `http://${APP_HOST}:5188`;
const bindings: typeof env & { APP_URL?: string } = env;

beforeAll(() => {
  bindings.APP_URL = APP_URL;
  const provider = createFakeOAuthApi();
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => provider.handle(input, init));
});
afterAll(() => {
  delete bindings.APP_URL;
  vi.restoreAllMocks();
});

async function started(
  email: string,
): Promise<
  Awaited<ReturnType<typeof setupEndpoint>> &
    Awaited<ReturnType<typeof authorize>> & { path: string }
> {
  const ctx = await setupEndpoint(email);
  await fill(ctx);
  const auth = await authorize(ctx);
  const path = `/${ctx.team.id}/${ctx.connection.id}/api/callback?code=good-code&state=${encodeURIComponent(auth.state)}`;
  return { ...ctx, ...auth, path };
}

describe("app host", () => {
  it("is the app, and no team may add it as a custom domain", async () => {
    const production = {
      ...env,
      APP_URL: "https://app.apigate.dev",
      PUBLIC_URL: "https://apigate.dev",
      UNKNOWN_HOSTS: "reject",
    };
    expect(await resolveHost(createDb(env), production, "app.apigate.dev")).toEqual({
      kind: "app",
    });
    expect(blockedDomains(env)).toContain(APP_HOST);
    expect((await request("/api/health", { host: APP_HOST })).status).toBe(200);
  });

  it("sends /docs on the app host to the apex, and leaves the apex's /docs to the static docs", async () => {
    const res = await request("/docs/cli/?x=1", { host: APP_HOST, redirect: "manual" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("http://127.0.0.1:5188/docs/cli/?x=1");
    expect((await request("/docs/cli/")).status).toBe(FELL_THROUGH);
  });

  it("finishes a connect on the public host and ends on the app host's blank done page", async () => {
    const ctx = await started("apex@example.com");
    const res = await request(ctx.path);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${APP_URL}/connect/done?ok=1`);
  });

  it("finishes a connect opened on the app host the same way", async () => {
    const ctx = await started("apphost@example.com");
    const res = await request(ctx.path, { host: APP_HOST });
    expect(res.headers.get("location")).toBe(`${APP_URL}/connect/done?ok=1`);
  });

  it("puts the app host in invitation links", async () => {
    const ctx = await setupEndpoint("inviter@example.com");
    await request(`/api/teams/${ctx.team.id}/invitations`, {
      method: "POST",
      as: ctx.owner.as,
      json: { email: "guest@example.com", role: "member" },
    });
    expect(JSON.stringify(sentEmails.at(-1))).toContain(
      `${APP_URL}/sign-in?email=guest%40example.com`,
    );
  });
});
