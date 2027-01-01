import { expect, it as bare, vi } from "vitest";

import { authorize, connect, fill } from "../../test/endpoint";
import { fakeProvider } from "../../test/fake-provider";
import { query } from "../../test/postgres";
import { request } from "../../test/request";
import { connectionTeam, details, signInStatus } from "../test/connection-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

it("rejects a reused or unknown state, and records provider errors", async () => {
  const ctx = await connectionTeam();
  await fill(ctx);
  const callback = `/${ctx.team.id}/${ctx.connection.id}/api/callback`;
  const first = await connect(ctx);
  const replay = await request(
    `${callback}?code=good-code&state=${encodeURIComponent(first.state)}`,
  );
  expect(replay.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done");
  expect(await signInStatus(ctx)).toMatchObject({ status: "connected", error: null });

  const bad = await connect(ctx, "bad-code");
  expect(bad.res.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done");
  const failed = await signInStatus(ctx);
  expect(failed.status).toBe("failed");
  expect(failed.error).toContain("Code expired");

  const denied = await authorize(ctx);
  const refused = await request(
    `${callback}?error=access_denied&error_description=No+thanks&state=${encodeURIComponent(denied.state)}`,
  );
  expect(refused.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done");
  expect(await signInStatus(ctx)).toMatchObject({ status: "failed", error: "No thanks" });
  const unknown = await request(`${callback}?code=good-code&state=nope`);
  expect(unknown.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done");
  expect((await details(ctx)).status).toBe("connected");
});

it("finishes from any device: the link is the proof, and only the newest link works", async () => {
  const ctx = await connectionTeam();
  await fill(ctx);
  const callback = `/${ctx.team.id}/${ctx.connection.id}/api/callback`;
  const older = await authorize(ctx);
  const newer = await authorize(ctx);
  expect(newer.expiresAt - Date.now()).toBeGreaterThan(29 * 60_000);
  expect(await signInStatus(ctx)).toMatchObject({ status: "waiting" });
  // The older link was replaced; opening it changes nothing.
  await request(`${callback}?code=good-code&state=${encodeURIComponent(older.state)}`);
  expect((await details(ctx)).status).toBe("ready");
  // The newer link works with no cookie or session, as on another laptop.
  const done = await request(`${callback}?code=good-code&state=${encodeURIComponent(newer.state)}`);
  expect(done.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done?ok=1");
  expect((await details(ctx)).status).toBe("connected");
  expect(await signInStatus(ctx)).toMatchObject({ status: "connected", error: null });
});

it("reports an expired link, and keeps the connection status for admins only", async () => {
  const ctx = await connectionTeam();
  await fill(ctx);
  expect(await signInStatus(ctx)).toMatchObject({ status: "none" });
  const { state } = await authorize(ctx);
  await query("update connection_states set expires_at = $1 where id = $2", [
    Date.now() - 1000,
    state,
  ]);
  expect(await signInStatus(ctx)).toMatchObject({ status: "expired" });
  const late = await request(
    `/${ctx.team.id}/${ctx.connection.id}/api/callback?code=good-code&state=${encodeURIComponent(state)}`,
  );
  expect(late.headers.get("location")).toBe("http://127.0.0.1:5188/connect/done");
  expect((await request(`${ctx.base}/status`)).status).toBe(401);
});
