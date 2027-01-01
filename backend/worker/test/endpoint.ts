import { expect } from "vitest";
import type { z } from "zod";

import {
  IntegrationSchema,
  ConnectionRecordSchema,
  UpdateConnectionResult,
  CreatedKeySchema,
} from "../schemas";
import { AuthorizeSchema } from "../schemas-connections";
import { ACME } from "./fake-oauth-api";
import { readReply } from "./read-reply";
import { replyShapes } from "./reply-shapes";
import { request } from "./request";
import { signIn } from "./sign-in";
import type { TestUser } from "./sign-in";

export type Endpoint = {
  owner: TestUser;
  team: z.output<typeof replyShapes.onboarding>["createdTeam"];
  connection: z.output<typeof ConnectionRecordSchema>;
  base: string;
};

type Authorization = z.output<typeof AuthorizeSchema> & { state: string };
type CreatedEndpoint = { integration: z.output<typeof IntegrationSchema>; ebase: string };

/** Signed-in owner with a team and an OAuth connection that is not filled in yet. `base` is the connection's API path. */
export async function setupEndpoint(email: string): Promise<Endpoint> {
  const owner = await signIn(email, "Ivy", "Integrator");
  const { createdTeam: team } = await readReply(
    await request("/api/onboarding", { method: "POST", as: owner.as }),
    replyShapes.onboarding,
  );
  const created = await request(`/api/teams/${team.id}/connections`, {
    method: "POST",
    as: owner.as,
    json: { name: "EMEA prod" },
  });
  expect(created.status).toBe(201);
  const connection = await readReply(created, ConnectionRecordSchema.loose());
  const base = `/api/teams/${team.id}/connections/${connection.id}`;
  return { owner, team, connection, base };
}

/** Supply the saved connection with the test provider settings. */
export async function fill(ctx: Endpoint): Promise<z.output<typeof UpdateConnectionResult>> {
  const res = await request(ctx.base, {
    method: "PATCH",
    as: ctx.owner.as,
    json: { clientId: "key123", clientSecret: "secret456", providerConfig: ACME },
  });
  expect(res.status).toBe(200);
  return readReply(res, UpdateConnectionResult.loose());
}

/** Clicks Connect: the provider URL, its state and when the link expires. */
export async function authorize(ctx: Pick<Endpoint, "owner" | "base">): Promise<Authorization> {
  const auth = await request(`${ctx.base}/authorize`, { method: "POST", as: ctx.owner.as });
  expect(auth.status).toBe(200);
  const { authorizeUrl, expiresAt } = await readReply(auth, AuthorizeSchema);
  const state = new URL(authorizeUrl).searchParams.get("state");
  if (state === null) throw new Error("Missing state in the test provider URL");
  return { authorizeUrl, state, expiresAt };
}

/** Runs Connect → provider → callback, as the browser would. */
export async function connect(
  ctx: Endpoint,
  code = "good-code",
): Promise<Authorization & { res: Response }> {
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
): Promise<CreatedEndpoint> {
  const res = await request(`/api/teams/${ctx.team.id}/integrations`, {
    method: "POST",
    as: ctx.owner.as,
    json: { upstreamUrl: ACME.apiBaseUrl, connectionId: ctx.connection.id, ...extra },
  });
  expect(res.status).toBe(201);
  const integration = await readReply(res, IntegrationSchema.loose());
  return { integration, ebase: `/api/teams/${ctx.team.id}/integrations/${integration.id}` };
}

/** Create a test key for the whole team or for a single integration. */
export async function createKey(
  ctx: Pick<Endpoint, "owner" | "team">,
  integrationId: string | null = null,
): Promise<z.output<typeof CreatedKeySchema>> {
  const res = await request(`/api/teams/${ctx.team.id}/keys`, {
    method: "POST",
    as: ctx.owner.as,
    json: { name: "CI", integrationId },
  });
  expect(res.status).toBe(201);
  return readReply(res, CreatedKeySchema.loose());
}

/** A connected connection with one endpoint on it: `integration` is the endpoint, `ebase` its API path. */
export async function connectedEndpoint(
  email: string,
  extra: Record<string, unknown> = {},
): Promise<Endpoint & CreatedEndpoint> {
  const ctx = await setupEndpoint(email);
  await fill(ctx);
  await connect(ctx);
  const endpoint = await addEndpoint(ctx, extra);
  return { ...ctx, ...endpoint };
}
