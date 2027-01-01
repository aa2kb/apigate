import { env } from "cloudflare:workers";
import { expect, it as bare, vi } from "vitest";

import { connect, fill } from "../../test/endpoint";
import type { Endpoint } from "../../test/endpoint";
import { fakeProvider } from "../../test/fake-provider";
import { query } from "../../test/postgres";
import { request } from "../../test/request";
import { connectionTeam, activity, details } from "../test/connection-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

async function connectedWithExpiry(msFromNow: number): Promise<Endpoint> {
  const ctx = await connectionTeam();
  await fill(ctx);
  await connect(ctx);
  await query("update connection_tokens set access_expires_at = $1 where connection_id = $2", [
    Date.now() + msFromNow,
    ctx.connection.id,
  ]);
  return ctx;
}

it("the hourly job refreshes only tokens that expire in two hours", async ({ upstream }) => {
  const soon = await connectedWithExpiry(90 * 60_000);
  const later = await connectedWithExpiry(5 * 3_600_000);
  const { refreshExpiringTokens } = await import("../../gateway/cron");
  const before = upstream.state.refreshCalls;
  const summary = await refreshExpiringTokens(env);
  expect(summary.refreshed).toBeGreaterThanOrEqual(1);
  expect(upstream.state.refreshCalls - before).toBe(summary.refreshed);
  const refreshedToken = await details(soon);
  const unexpiredToken = await details(later);
  expect(refreshedToken.token?.expiresAt).toBeGreaterThan(Date.now() + 7 * 3_600_000);
  expect(unexpiredToken.token?.expiresAt).toBeLessThan(Date.now() + 6 * 3_600_000);
  const soonRefresh = (await activity(soon)).events.find(
    (event) => event.action === "token.refreshed",
  );
  expect(soonRefresh).toMatchObject({
    source: "cron",
    actor: null,
    metadata: { name: "EMEA prod" },
  });
  expect((await activity(later)).events.some((event) => event.action === "token.refreshed")).toBe(
    false,
  );
});

it("records a manual refresh once, as the user who clicked it", async () => {
  const ctx = await connectedWithExpiry(3_600_000);
  expect((await request(`${ctx.base}/refresh`, { method: "POST", as: ctx.owner.as })).status).toBe(
    200,
  );
  const refreshes = (await activity(ctx)).events.filter(
    (event) => event.action === "token.refreshed",
  );
  expect(refreshes).toHaveLength(1);
  expect(refreshes[0]).toMatchObject({ source: "user", actor: { email: ctx.owner.email } });
});

it("marks the connection needs_reconnect after 3 failed refreshes", async ({ upstream }) => {
  const ctx = await connectedWithExpiry(-1000);
  upstream.state.failRefresh = true;
  for (let i = 0; i < 3; i++) {
    const res = await request(`${ctx.base}/refresh`, { method: "POST", as: ctx.owner.as });
    expect(res.status).toBeGreaterThanOrEqual(400);
  }
  const after = await details(ctx);
  expect(after.status).toBe("needs_reconnect");
  expect(after.token?.refreshFailures).toBe(3);
  const { events } = await activity(ctx);
  expect(events.map((event) => event.action)).toContain("connection.needs_reconnect");
  expect(events.find((event) => event.action === "token.refresh_failed")).toMatchObject({
    source: "user",
    integrationId: null,
    metadata: { connectionId: ctx.connection.id },
  });
});
