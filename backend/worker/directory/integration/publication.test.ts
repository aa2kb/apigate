import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";

import { getCipher } from "../../lib/cipher";
import { defaultGatewayId } from "../../lib/default-gateway-id";
import { randomId } from "../../lib/random-id";
import { requirePresent } from "../../lib/require-present";
import { testBindings } from "../../test/backend-bindings";
import type { Endpoint } from "../../test/endpoint";
import { addEndpoint, createKey, setupEndpoint } from "../../test/endpoint";
import { query } from "../../test/postgres";
import { request } from "../../test/request";
import type { Activity } from "../activity";
import { applyEvent } from "../apply-event";
import { eventFor } from "../event-for";
import { projections } from "../projections";
import { publish } from "../publish";
import { directoryKey } from "../snapshot";
import type { DirectoryEnv } from "../snapshot";
import { unpackSnapshot } from "../unpack-snapshot";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
afterEach(() => vi.restoreAllMocks());
const local = testBindings();
type TeamFixture = {
  ctx: Endpoint;
  teamId: string;
  gatewayId: string;
  endpointId: string;
  key: string;
  keyId: string;
};
async function prepareTeam(): Promise<TeamFixture> {
  const ctx = await setupEndpoint(`${randomId()}@example.com`);
  const { integration } = await addEndpoint(ctx, { connectionId: null });
  const { key, record } = await createKey(ctx);
  const teamId = ctx.team.id;
  const gatewayId = defaultGatewayId(teamId);
  return { ctx, teamId, gatewayId, endpointId: integration.id, key, keyId: record.id };
}
function publicationState(): {
  raw: Map<string, string>;
  state: Map<string, string>;
  bindings: DirectoryEnv;
  storage: DurableObjectStorage;
  deleteAlarm: ReturnType<typeof vi.fn>;
} {
  const raw = new Map<string, string>();
  const state = new Map<string, string>();
  const deleteAlarm = vi.fn();
  const storage = {
    setAlarm: vi.fn(),
    deleteAlarm,
    list: () => new Map(state),
    put: (k: string, v: string) => state.set(k, v),
    delete: (k: string) => state.delete(k),
  } as unknown as DurableObjectStorage;
  const bindings = {
    ...env,
    GATEWAY_KV: {
      put: vi.fn((k: string, v: string) => raw.set(k, v)).mockRejectedValueOnce(new Error("busy")),
      get: (k: string) => raw.get(k),
      delete: (k: string) => raw.delete(k),
      list: () => ({ list_complete: true, keys: Array.from(raw.keys(), (name) => ({ name })) }),
    },
  } as unknown as DirectoryEnv;
  return { raw, state, bindings, storage, deleteAlarm };
}
it("publishes scoped encrypted snapshots, compares, retries partial writes and removes obsolete addresses", async () => {
  const { ctx, teamId, endpointId, key, keyId } = await prepareTeam();
  const foreign = await prepareTeam();
  const { raw, state, bindings, storage, deleteAlarm } = publicationState();
  await expect(publish(bindings, storage, { audit: false })).rejects.toThrow("busy");
  expect(deleteAlarm).not.toHaveBeenCalled();
  const result = await publish(bindings, storage, { audit: true });
  expect(result.compared).toBeGreaterThanOrEqual(4);
  expect((await publish(bindings, storage, { audit: true })).written).toBe(0);
  const address = await directoryKey(`legacy:${teamId}`);
  const sealed = requirePresent(raw.get(address), "snapshot");
  const row = await unpackSnapshot(local, address, sealed);
  expect(sealed).not.toContain(teamId);
  expect(JSON.stringify(row)).not.toContain(key);
  expect(JSON.stringify(row)).not.toContain(foreign.teamId);
  expect(row.endpoints[0]?.target.id).toBe(endpointId);
  expect(row.grants[0]?.id).toBe(keyId);
  expect(row.grants[0]).not.toHaveProperty("keyEnc");
  await expect(
    unpackSnapshot(local, await directoryKey(`legacy:${foreign.teamId}`), sealed),
  ).rejects.toThrow();
  expect(
    (
      await request(`/api/teams/${teamId}/keys/${keyId}`, {
        as: ctx.owner.as,
        method: "DELETE",
      })
    ).status,
  ).toBe(200);
  raw.set("v1:obsolete", "invalid");
  state.set("v1:obsolete", "obsolete");
  await publish(bindings, storage, { audit: true });
  expect(raw.has("v1:obsolete")).toBe(false);
  expect(
    (await unpackSnapshot(local, address, requirePresent(raw.get(address), "snapshot"))).grants,
  ).toHaveLength(0);
  raw.set(address, "corrupt");
  await expect(publish(bindings, storage, { audit: true })).rejects.toThrow();
});
async function sampleActivity(
  { teamId, endpointId, gatewayId, keyId }: TeamFixture,
  revision: number,
): Promise<Activity> {
  const at = Date.now();

  const profileId = `usr_${"0".repeat(64)}`;
  const field = {
    teamId,
    profileId,
    endpointId,
    at,
    field: "id" as const,
    source: "header · x-user-id",
    valueEnc: await (await getCipher(local)).encrypt("fixture"),
  };
  return {
    teamId,
    endpointId,
    gatewayId,
    keyId,
    connectionId: null,
    at,
    ms: 17,
    status: 200,
    identity: {
      revision,
      hints: ["header · x-user-id"],
      profile: { profileId, records: [field], route: "GET /items" },
    },
  };
}
it("replayed and out-of-order activity is atomic, scoped and cannot double count a hint", async () => {
  const fixture = await prepareTeam();
  const { ctx, teamId, endpointId, keyId, key } = fixture;
  const revision = 1;
  const rule = {
    automatic: true,
    kind: "person",
    fields: {},
    server: { keyId, namespace: "crm", overwritesClientInput: true },
  };
  const base = `/api/teams/${teamId}/integrations/${endpointId}`;
  expect(
    (
      await request(`${base}/identity`, {
        as: ctx.owner.as,
        method: "PUT",
        json: { revision: 0, rule },
      })
    ).status,
  ).toBe(200);
  const row = (await projections(local)).records.get(await directoryKey(`legacy:${teamId}`));
  expect(row?.endpoints[0]?.identity?.revision).toBe(revision);
  const input = await sampleActivity(fixture, revision);
  const { at } = input;
  const id = randomId(12);
  const event = await eventFor(local, id, input);
  expect(Object.keys(event).toSorted()).toEqual(["data", "id", "kind"]);
  expect(event.data).not.toContain(key);
  const withBody = { ...input, body: key };
  await expect(eventFor(local, id, withBody)).rejects.toThrow();
  await expect(applyEvent(local, { ...event, id: randomId(12) })).rejects.toThrow();
  await Promise.all([applyEvent(local, event), applyEvent(local, event)]);
  await applyEvent(
    local,
    await eventFor(local, randomId(12), { ...input, identity: undefined, at: at - 1 }),
  );
  const count = async (table: string): Promise<unknown> =>
    (await query(`SELECT COUNT(*)::int AS n FROM ${table} WHERE endpoint_id=$1`, [endpointId])).n;
  expect(await count("user_requests")).toBe(1);
  expect(await count("profile_fields")).toBe(1);
  expect(
    (await query("SELECT count FROM identity_hints WHERE endpoint_id=$1", [endpointId])).count,
  ).toBe(1);
  expect(
    (await query("SELECT last_used_at::float8 FROM gateway_keys WHERE id=$1", [keyId]))
      .last_used_at,
  ).toBe(at);
});
