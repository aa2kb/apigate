import { describe, expect, it, vi } from "vitest";

import { defaultGatewayId } from "../../lib/default-gateway-id";
import { DAY } from "../../lib/time";
import { AddressSchema, CooldownSchema, TeamDomainsSchema } from "../../schemas-domains";
import { Sharing } from "../../schemas-workspace";
import { nextAllowedAt } from "../../services/team-slugs";
import { addEndpoint, createKey, setupEndpoint } from "../../test/endpoint";
import { query } from "../../test/postgres";
import { readReply } from "../../test/read-reply";
import { replyShapes } from "../../test/reply-shapes";
import { request } from "../../test/request";
import { teamWithRoles } from "../../test/team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
const json = (res: Response): Promise<unknown> => res.json();

async function createGateway(base: string, as: string, name: string): Promise<string> {
  const res = await request(`${base}/gateways`, { as, method: "POST", json: { name } });
  return (await readReply(res, replyShapes.created)).id;
}

describe("workspace addresses", () => {
  it("limits concurrent changes atomically, including changes through the explicit default gateway", async () => {
    const { teamId, admin, owner } = await teamWithRoles("address-lock");
    const base = `/api/teams/${teamId}`;
    const path = `${base}/domains`;
    const defaultId = defaultGatewayId(teamId);
    const explicit = `?gatewayId=${defaultId}`;
    const changeAddress = (slug: string, scope = "", as = admin.as): Promise<Response> =>
      request(`${path}/slug${scope}`, { as, method: "PATCH", json: { slug } });
    const [implicit, direct] = await Promise.all([
      changeAddress("norwood-aa"),
      changeAddress("norwood-bb", explicit, owner.as),
    ]);
    expect([implicit.status, direct.status].toSorted((left, right) => left - right)).toEqual([
      200, 429,
    ]);
    const [ok, limited] = implicit.ok ? [implicit, direct] : [direct, implicit];
    const result = TeamDomainsSchema.parse(await json(ok));
    expect(result.nextAllowedAt).toBeGreaterThan(Date.now() + DAY - 5000);
    const cooldown = await readReply(limited, CooldownSchema);
    expect(cooldown.error.nextAllowedAt).toBe(result.nextAllowedAt);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(86_390);
    const read = await readReply(await request(`${path}/address`, { as: admin.as }), AddressSchema);
    expect(read.nextAllowedAt).toBe(result.nextAllowedAt);
    const upper = await json(await changeAddress(read.slug.toUpperCase()));
    expect(upper).toHaveProperty("nextAllowedAt", result.nextAllowedAt);
    const stored = await query("select slug from teams where id=$1", [teamId]);

    expect(stored.slug).toBe(read.slug);
    const other = await createGateway(base, owner.as, "Other");
    const second = `?gatewayId=${other}`;
    expect((await changeAddress("norwood-second", second)).status).toBe(200);
    expect((await changeAddress("norwood-third", second)).status).toBe(429);
    const address = await request(`${path}/address`, { as: admin.as });
    expect(await json(address)).toHaveProperty("slug", read.slug);
    expect(nextAllowedAt(123, 122 + DAY)).toBe(123 + DAY);
    expect(nextAllowedAt(123, 123 + DAY)).toBeNull();
    await query("update gateways set slug_changed_at=$1 where id=$2", [
      Date.now() - DAY,
      defaultId,
    ]);
    expect((await changeAddress("norwood-after")).status).toBe(200);
  });
});

describe("list sharing", () => {
  it("returns only creators and authorized viewers with no private fields or cross-team rows", async () => {
    const { teamId, member, admin, outsider } = await teamWithRoles("viewers");
    const base = `/api/teams/${teamId}`;
    const id = defaultGatewayId(teamId);
    const second = await createGateway(base, admin.as, "Clients");
    const readSharing = (ids: string, as = member.as): Promise<Response> =>
      request(`${base}/sharing?kind=gateways&ids=${ids}`, { as });
    const response = await readSharing(`${id},${second}`);
    expect(response.headers.has("server-timing")).toBe(true);
    const data = await json(response);
    const shared = Sharing.parse(data);
    expect(shared).toMatchObject({ scope: "shared", memberCount: 3 });
    expect(shared.members).toHaveLength(3);
    expect(shared.items.map((i) => i.owner?.name)).toEqual(["viewers owner", "viewers admin"]);
    expect(JSON.stringify(data)).not.toContain("@");
    const group = await readReply(
      await request(`${base}/groups`, {
        as: admin.as,
        method: "POST",
        json: { name: "Task", method: "GET", pattern: "/task/{id}" },
      }),
      replyShapes.created,
    );
    const groups = `${base}/sharing?kind=groups&ids=${group.id}`;
    const visible = await json(await request(groups, { as: member.as }));
    expect(Sharing.parse(visible).items[0]?.owner?.name).toBe("viewers admin");
    const creator = shared.items[1]?.owner;
    if (!creator) throw new Error("Expected a creator");
    expect(
      (await request(`${base}/members/${creator.userId}`, { as: admin.as, method: "DELETE" }))
        .status,
    ).toBe(200);
    const after = Sharing.parse(await json(await readSharing(second)));
    expect(after.items[0]?.owner).toBeNull();
    expect(after.memberCount).toBe(2);
    expect((await readSharing(id, outsider.as)).status).toBe(404);
    expect((await readSharing(Array.from({ length: 101 }, () => id).join(","))).status).toBe(400);
    const foreign = await setupEndpoint("foreign@example.com");
    expect((await readSharing(`${id},${defaultGatewayId(foreign.team.id)}`)).status).toBe(404);
    await verifyPersonalResources(foreign);
  });
});

async function verifyPersonalResources(
  foreign: Awaited<ReturnType<typeof setupEndpoint>>,
): Promise<void> {
  const { integration } = await addEndpoint(foreign, { connectionId: null });
  const { record } = await createKey(foreign);
  for (const { kind, item } of [
    { kind: "connections", item: foreign.connection },
    { kind: "integrations", item: integration },
    { kind: "keys", item: record },
  ]) {
    const res = await request(`/api/teams/${foreign.team.id}/sharing?kind=${kind}&ids=${item.id}`, {
      as: foreign.owner.as,
    });
    const value = await json(res);
    expect(Sharing.parse(value)).toMatchObject({
      scope: "personal",
      memberCount: 1,
      items: [{ id: item.id, owner: { name: "Ivy Integrator" } }],
    });
    expect(JSON.stringify(value)).not.toMatch(/sgw_|secret|keyHash|keyEnc/i);
  }
}
