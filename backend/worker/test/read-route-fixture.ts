import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { expect, vi } from "vitest";
import type { Mock } from "vitest";

import { createDb } from "../../db/client";
import * as schema from "../../db/schema";
import { getCipher } from "../lib/cipher";
import { AvatarSchema } from "../schemas";
import type { Bindings } from "../types";
import { cliShapes } from "./cli-shapes";
import { connectedEndpoint, createKey } from "./endpoint";
import { legacyGateway } from "./legacy-gateway";
import { pausedBindings } from "./paused-service";
import { readReply } from "./read-reply";
import { request } from "./request";

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 9]);
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 64"><path fill="#fff" d="M0 0H240V64H0Z"/></svg>';

type ReadRoutes = {
  readonly as: string;
  readonly key: string;
  readonly teamId: string;
  /** API path of the endpoint. */
  readonly ebase: string;
  readonly bindings: Bindings;
  readonly send: Mock;
  /** Real paths for route patterns that name a stored file or a brand. */
  readonly aliases: Readonly<Record<string, string>>;
  /** A stored ID for every route parameter. */
  readonly values: Readonly<Record<string, string>>;
};

type Person = { teamId: string; profileId: string; endpointId: string; gatewayId: string };

/** Saves one request and one field of a customer, so that the people routes have something to show. */
async function savePerson({ gatewayId, ...person }: Person): Promise<void> {
  const db = createDb(env);
  const at = Date.now();
  await db.insert(schema.userRequests).values({
    ...person,
    requestId: "request12345",
    gatewayId,
    at,
    route: "GET /me",
    status: 200,
    ms: 1,
  });
  const cipher = await getCipher(env as never);
  const value = JSON.stringify({ value: "sample", namespace: "demo", kind: "user" });
  await db
    .insert(schema.profileFields)
    .values({ ...person, field: "id", source: "test", at, valueEnc: await cipher.encrypt(value) });
}

/** Uploads an avatar and a logo, and returns the paths that serve them. */
async function uploadImages(teamId: string, as: string): Promise<Record<string, string>> {
  const uploaded = await request("/api/me/avatar", { method: "PUT", as, body: PNG });
  const { imageUrl } = await readReply(uploaded, AvatarSchema);
  const body = new TextEncoder().encode(SVG);
  const saved = await request(`/api/teams/${teamId}/branding/logo`, { method: "PUT", as, body });
  const { logoUrl } = await readReply(saved, cliShapes.logo);
  const [brand] = await createDb(env)
    .select()
    .from(schema.teamBranding)
    .where(eq(schema.teamBranding.teamId, teamId));
  expect(brand).toBeDefined();
  return {
    "/api/avatars/:userId/:file": imageUrl,
    "/api/logos/:file": logoUrl,
    "/api/branding/:brandId": `/api/branding/${brand!.publicId}`,
  };
}

/** A workspace with something behind every GET route, and the bindings of a paused service. */
export async function readRouteFixture(email: string): Promise<ReadRoutes> {
  const { owner, team, integration, connection, ebase } = await connectedEndpoint(email);
  const { key } = await createKey({ owner, team }, integration.id);
  const aliases = await uploadImages(team.id, owner.as);
  const { address, sealed, gatewayId } = await legacyGateway(pausedBindings(), team.id);
  const send = vi.fn(async () => {});
  const bindings = pausedBindings({
    QUEUE_EVENTS: { send },
    GATEWAY_KV: { get: async (name: string) => (name === address ? sealed : null) },
  });
  const profileId = `usr_${"1".repeat(64)}`;
  await savePerson({ teamId: team.id, profileId, endpointId: integration.id, gatewayId });
  const values = {
    teamId: team.id,
    connectionId: connection.id,
    integrationId: integration.id,
    profileId,
  };
  return { as: owner.as, key, teamId: team.id, ebase, bindings, send, aliases, values };
}
