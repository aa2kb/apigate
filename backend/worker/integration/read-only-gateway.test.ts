import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it as bare, vi } from "vitest";

import { createDb } from "../../db/client";
import { forwardToExistingApp } from "../bridge";
import { ensureFreshToken } from "../gateway/token-manager";
import { getCipher } from "../lib/cipher";
import { DAY } from "../lib/time";
import { connect, connectedEndpoint, createKey, fill, setupEndpoint } from "../test/endpoint";
import { fakeProvider } from "../test/fake-provider";
import { legacyGateway } from "../test/legacy-gateway";
import { pausedBindings } from "../test/paused-service";
import { TEST_ORIGIN } from "../test/request";

const it = bare.extend("upstream", { auto: true }, fakeProvider);

it("forwards the legacy gateway through KV and queues usage instead of writing to the database", async () => {
  const { team, integration, owner } = await connectedEndpoint("legacy-read@example.com");
  const { key } = await createKey({ owner, team }, integration.id);
  const url = `${TEST_ORIGIN}/${team.id}/${integration.id}/api/router/me`;
  const { address, sealed } = await legacyGateway(pausedBindings(), team.id);
  const send = vi.fn(async () => {});
  const frozen = pausedBindings({
    QUEUE_EVENTS: { send },
    GATEWAY_KV: { get: async (name: string) => (name === address ? sealed : null) },
  });
  const ctx = createExecutionContext();
  const call = (token: string): Promise<Response | null> =>
    forwardToExistingApp(
      new Request(url, { method: "POST", headers: { authorization: `Bearer ${token}` } }),
      frozen,
      ctx,
    );
  expect((await call("invalid"))?.status).toBe(401);
  expect((await call(key))?.status).toBe(200);
  await waitOnExecutionContext(ctx);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ kind: "activity" }));
});

it("uses an unexpired provider token without ever spending a refresh token", async ({
  upstream,
}) => {
  const ctx = await setupEndpoint("paused-oauth@example.com");
  await fill(ctx);
  await connect(ctx);
  const deps = {
    db: createDb(pausedBindings()),
    cipher: await getCipher(env as never),
    publicUrl: TEST_ORIGIN,
    readOnly: true,
  };
  const call = {
    connectionId: ctx.connection.id,
    trigger: { source: "cron" as const },
    minValidityMs: DAY,
  };
  const normal = await ensureFreshToken(deps, { ...call, force: false });
  expect(normal).toMatchObject({ ok: true, refreshed: false });
  const forced = await ensureFreshToken(deps, { ...call, force: true });
  expect(forced).toMatchObject({ ok: false, code: "refresh_failed" });
  expect(upstream.state.refreshCalls).toBe(0);
});
