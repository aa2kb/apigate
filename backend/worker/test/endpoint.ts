import { expect } from "vitest";

import { ACME } from "./fake-oauth-api";
import { request } from "./request";
import { signIn } from "./sign-in";

const json = async (res: Response) => (await res.json()) as any;

export type Endpoint = Awaited<ReturnType<typeof setupEndpoint>>;

/** Signed-in owner with a team and an OAuth connection that is not filled in yet. `base` is the connection's API path. */
export async function setupEndpoint(email: string) {
  const owner = await signIn(email, "Ivy", "Integrator");
  const { createdTeam: team } = await json(
    await request("/api/onboarding", { method: "POST", as: owner.as }),
  );
  const created = await request(`/api/teams/${team.id}/connections`, {
    method: "POST",
    as: owner.as,
    json: { name: "EMEA prod" },
  });
  expect(created.status).toBe(201);
  const connection = await json(created);
  const base = `/api/teams/${team.id}/connections/${connection.id}`;
  return { owner, team, connection, base };
}

export async function fill(ctx: Endpoint) {
  const res = await request(ctx.base, {
    method: "PATCH",
    as: ctx.owner.as,
    json: { clientId: "key123", clientSecret: "secret456", providerConfig: ACME },
  });
  expect(res.status).toBe(200);
  return json(res);
}

/** Clicks Connect: the provider URL, its state and when the link expires. */
export async function authorize(ctx: Pick<Endpoint, "owner" | "base">) {
  const auth = await request(`${ctx.base}/authorize`, { method: "POST", as: ctx.owner.as });
  expect(auth.status).toBe(200);
  const { authorizeUrl, expiresAt } = await json(auth);
  const state = new URL(authorizeUrl).searchParams.get("state")!;
  return { authorizeUrl, state, expiresAt };
}

/** Runs Connect → provider → callback, as the browser would. */
export async function connect(ctx: Endpoint, code = "good-code") {
  const started = await authorize(ctx);
  const res = await request(
    `/${ctx.team.id}/${ctx.connection.id}/api/callback?code=${code}&state=${encodeURIComponent(started.state)}`,
  );
  return { ...started, res };
}

/** Creates an endpoint on the team's Acme API: with the connection by default (it must be connected), `connectionId: null` for a public upstream. */
export async function addEndpoint(
  ctx: Pick<Endpoint, "owner" | "team" | "connection">,
  extra: Record<string, unknown> = {},
) {
  const res = await request(`/api/teams/${ctx.team.id}/integrations`, {
    method: "POST",
    as: ctx.owner.as,
    json: { upstreamUrl: ACME.apiBaseUrl, connectionId: ctx.connection.id, ...extra },
  });
  expect(res.status).toBe(201);
  const integration = await json(res);
  return { integration, ebase: `/api/teams/${ctx.team.id}/integrations/${integration.id}` };
}

export async function createKey(
  ctx: Pick<Endpoint, "owner" | "team">,
  integrationId: string | null = null,
) {
  const res = await request(`/api/teams/${ctx.team.id}/keys`, {
    method: "POST",
    as: ctx.owner.as,
    json: { name: "CI", integrationId },
  });
  expect(res.status).toBe(201);
  return json(res);
}

/** A connected connection with one endpoint on it: `integration` is the endpoint, `ebase` its API path. */
export async function connectedEndpoint(email: string, extra: Record<string, unknown> = {}) {
  const ctx = await setupEndpoint(email);
  await fill(ctx);
  await connect(ctx);
  const endpoint = await addEndpoint(ctx, extra);
  return { ...ctx, ...endpoint };
}
