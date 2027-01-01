import { env } from "cloudflare:workers";
import { expect, it as bare, vi } from "vitest";
import { z } from "zod";

import { createDb } from "../../../db/client";
import { getCipher } from "../../lib/cipher";
import { MeSchema } from "../../schemas";
import { adoptLegacyTokens } from "../../services/tokens";
import { createKey } from "../../test/endpoint";
import type { Endpoint } from "../../test/endpoint";
import { ACME } from "../../test/fake-oauth-api";
import { fakeProvider } from "../../test/fake-provider";
import { query } from "../../test/postgres";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { json, endpointTeam, bearer } from "../test/endpoint-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

const cipherConfig = z.object({ TOKEN_ENCRYPTION_KEY: z.string() });

async function insertLegacyTokens(
  ctx: Endpoint,
  id: string,
  t: number,
): Promise<Awaited<ReturnType<typeof getCipher>>> {
  const me = await readReply(await request("/api/me", { as: ctx.owner.as }), MeSchema);
  const cipher = await getCipher(cipherConfig.parse(env));
  await query(
    "insert into integrations (id, team_id, provider, name, status, client_id, client_secret_enc, provider_config, created_by, created_at, updated_at) values ($1, $2, 'oauth2', 'Old endpoint', 'connected', 'key123', $3, $4, $5, $6, $7)",
    [id, ctx.team.id, await cipher.encrypt("secret456"), JSON.stringify(ACME), me.user.id, t, t],
  );
  await query(
    "insert into oauth_tokens (integration_id, access_token_enc, refresh_token_enc, token_type, access_expires_at, refreshed_at, refresh_failures, key_version) values ($1, $2, $3, 'Bearer', $4, $5, 0, $6)",
    [
      id,
      await cipher.encrypt("at-legacy"),
      await cipher.encrypt("rt-legacy"),
      t + 5 * 3_600_000,
      t,
      cipher.version,
    ],
  );
  return cipher;
}

async function verifyImportedEndpoint(ctx: Endpoint, id: string): Promise<string> {
  const integration = await json(
    await request(`/api/teams/${ctx.team.id}/integrations/${id}`, { as: ctx.owner.as }),
  );
  expect(integration).toMatchObject({
    id,
    name: "Old endpoint",
    status: "connected",
    authentication: "oauth",
    connectionId: id,
    upstreamUrl: ACME.apiBaseUrl,
    timeoutSeconds: 120,
    routePath: null,
    rateLimitPerMinute: 0,
    logRequests: true,
  });
  const path = `/api/teams/${ctx.team.id}/connections/${id}`;
  const connection = await json(await request(path, { as: ctx.owner.as }));
  expect(connection).toMatchObject({
    id,
    status: "connected",
    allowedHost: "api.acme.test",
    hasClientSecret: true,
    endpoints: [{ id, name: "Old endpoint" }],
  });
  const callback = `http://127.0.0.1:5188/${ctx.team.id}/${id}/api/callback`;
  expect(connection).toHaveProperty("callbackUrl", callback);
  return path;
}
it("keep their id, URL, access and sign-in when the migration runs", async ({ upstream }) => {
  const ctx = await endpointTeam();
  const id = "in_legacy0000000001";
  const t = Date.now();
  const cipher = await insertLegacyTokens(ctx, id, t);
  upstream.state.validAccess.add("at-legacy");
  const { key } = await createKey(ctx);

  // A retained legacy record has the same id on both sides after import.
  await query(
    `insert into connections (id, team_id, provider, name, status, client_id, client_secret_enc, provider_config, created_by, created_at, updated_at)
      select id, team_id, provider, name, status, client_id, client_secret_enc, provider_config, created_by, created_at, updated_at
      from integrations where id=$1`,
    [id],
  );
  await query(
    `update integrations set connection_id=id, upstream_url=provider_config->>'apiBaseUrl', timeout_seconds=120 where id=$1`,
    [id],
  );
  await adoptLegacyTokens(createDb(env), id);

  const path = await verifyImportedEndpoint(ctx, id);
  // The same gateway URL and the same gateway key work, signed with the saved token.
  const res = await request(`/${ctx.team.id}/${id}/api/router/me`, bearer(key));
  expect(res.status).toBe(200);
  expect(upstream.state.calls.at(-1)?.headers.authorization).toBe("Bearer at-legacy");

  // The previous version, still running during the deploy, rotates the token: the newer one is taken over.
  const newer = t + 60_000;
  await query(
    "update oauth_tokens set access_token_enc = $1, refresh_token_enc = $2, refreshed_at = $3, access_expires_at = $4 where integration_id = $5",
    [
      await cipher.encrypt("at-rotated"),
      await cipher.encrypt("rt-rotated"),
      newer,
      newer + 3_600_000,
      id,
    ],
  );
  // Reading the connection takes the newer token over; the access token the gateway already holds stays valid until it expires.
  const refreshed = await request(path, { as: ctx.owner.as });
  expect(await json(refreshed)).toMatchObject({ status: "connected" });
  const row = await query<{ access_token_enc: string; refreshed_at: number }>(
    "select access_token_enc, refreshed_at::float8 from connection_tokens where connection_id = $1",
    [id],
  );
  expect(row.refreshed_at).toBe(newer);
  expect(await cipher.decrypt(row.access_token_enc)).toBe("at-rotated");
});
