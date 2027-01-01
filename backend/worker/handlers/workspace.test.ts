import { describe, expect, it, vi } from "vitest";

import { defaultGatewayId } from "../lib/default-gateway-id";
import { DAY } from "../lib/time";
import { AddressSchema, CooldownSchema, TeamDomainsSchema } from "../schemas-domains";
import { Branding, PublicTheme, Sharing } from "../schemas-workspace";
import { nextAllowedAt } from "../services/team-slugs";
import { addEndpoint, authorize, createKey, fill, setupEndpoint } from "../test/endpoint";
import { sentEmails } from "../test/fake-email";
import { query } from "../test/postgres";
import { readReply } from "../test/read-reply";
import { replyShapes } from "../test/reply-shapes";
import { request } from "../test/request";
import { teamWithRoles } from "../test/team";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const palette = {
  publicHeader: true,
  accentColor: "#EFAB45",
  headerBackground: "#123456",
  headerText: "#FFFFFF",
};
const logo =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 64"><path fill="#fff" d="M0 0H240V64H0Z"/></svg>';
const svg = (body: string): Uint8Array => new TextEncoder().encode(body);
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
    const change = (slug: string, query = "", as = admin.as): Promise<Response> =>
      request(`${path}/slug${query}`, { as, method: "PATCH", json: { slug } });
    const [a, b] = await Promise.all([
      change("norwood-aa"),
      change("norwood-bb", explicit, owner.as),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 429]);
    const [ok, limited] = a.ok ? [a, b] : [b, a];
    const result = TeamDomainsSchema.parse(await json(ok));
    expect(result.nextAllowedAt).toBeGreaterThan(Date.now() + DAY - 5000);
    const cooldown = await readReply(limited, CooldownSchema);
    expect(cooldown.error.nextAllowedAt).toBe(result.nextAllowedAt);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(86_390);
    const read = await readReply(await request(`${path}/address`, { as: admin.as }), AddressSchema);
    expect(read.nextAllowedAt).toBe(result.nextAllowedAt);
    const upper = await json(await change(read.slug.toUpperCase()));
    expect(upper).toHaveProperty("nextAllowedAt", result.nextAllowedAt);
    const stored = await query("select slug from teams where id=$1", [teamId]);
    expect(stored?.slug).toBe(read.slug);
    const other = await createGateway(base, owner.as, "Other");
    const second = `?gatewayId=${other}`;
    expect((await change("norwood-second", second)).status).toBe(200);
    expect((await change("norwood-third", second)).status).toBe(429);
    const address = await request(`${path}/address`, { as: admin.as });
    expect(await json(address)).toHaveProperty("slug", read.slug);
    expect(nextAllowedAt(123, 122 + DAY)).toBe(123 + DAY);
    expect(nextAllowedAt(123, 123 + DAY)).toBeNull();
    await query("update gateways set slug_changed_at=$1 where id=$2", [
      Date.now() - DAY,
      defaultId,
    ]);
    expect((await change("norwood-after")).status).toBe(200);
  });
});

describe("workspace branding", () => {
  it("validates colours and applies header, logo and accent to team mail and scoped public links", async () => {
    const { teamId, owner, member, admin, outsider } = await teamWithRoles("theme");
    const base = `/api/teams/${teamId}`;
    const get = (as: string): Promise<Response> => request(`${base}/branding`, { as });
    const put = (data: object, as = admin.as): Promise<Response> =>
      request(`${base}/branding`, { as, method: "PUT", json: data });
    const upload = (body: Uint8Array, as = admin.as): Promise<Response> =>
      request(`${base}/branding/logo`, { as, method: "PUT", body });
    expect(Branding.parse(await json(await get(member.as)))).toMatchObject({
      customColors: false,
      publicHeader: false,
      logoUrl: null,
      can: { edit: false },
    });
    expect((await get(outsider.as)).status).toBe(404);
    expect((await put(palette, member.as)).status).toBe(403);
    expect((await upload(svg(logo), member.as)).status).toBe(403);
    expect((await put({ ...palette, headerText: "#123455" })).status).toBe(400);
    expect((await put({ ...palette, accentColor: "red" })).status).toBe(400);
    expect((await put({ ...palette, logoUrl: "external" })).status).toBe(400);
    expect(
      (await put({ ...palette, customColors: false, headerBackground: "#ffffff" })).status,
    ).toBe(400);
    const saved = Branding.parse(await json(await put(palette)));
    expect(saved).toMatchObject({
      accentColor: "#efab45",
      headerText: "#ffffff",
      customColors: true,
      can: { edit: true },
    });
    const uploaded = Branding.parse(await json(await upload(svg(logo))));
    expect(uploaded.accentColor).toBe(saved.accentColor);
    const url = uploaded.logoUrl;
    if (!url) throw new Error("Missing SVG logo URL");
    const file = await request(url);
    expect(file.headers.get("content-type")).toBe("image/svg+xml");
    expect(file.headers.get("content-security-policy")).toContain("sandbox");
    expect(file.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await file.text()).toBe(logo);
    expect(
      (
        await request(`${base}/invitations`, {
          as: owner.as,
          method: "POST",
          json: { email: "themed@example.com", role: "member" },
        })
      ).status,
    ).toBe(201);
    const mail = sentEmails.at(-1)!;
    for (const part of [url, "#efab45", "#123456", "#ffffff", "color:#000000"]) {
      expect(mail.html).toContain(part);
    }
    const brand = /brand=([a-z0-9]{32})/.exec(mail.text)![1];
    const path = `/api/branding/${brand}`;
    const published = await json(await request(path));
    expect(PublicTheme.strict().parse(published)).toMatchObject({
      logoUrl: url,
      publicHeader: true,
      accentColor: "#efab45",
    });
    expect(JSON.stringify(published)).not.toContain(teamId);
    await put({ ...palette, publicHeader: false });
    expect(await json(await request(path))).toMatchObject({
      logoUrl: null,
      publicHeader: false,
      accentColor: "#efab45",
    });
    expect(
      (await request(`${base}/branding/logo`, { method: "DELETE", as: owner.as })).status,
    ).toBe(200);
    expect((await request(url)).status).toBe(404);
    expect(await json(await get(admin.as))).toMatchObject({ customColors: true, logoUrl: null });
    const stock = await json(await put({ ...palette, customColors: false }));
    expect(stock).toMatchObject({
      customColors: false,
      headerBackground: "#171717",
      publicHeader: true,
    });
    const reset = await request(`${base}/branding`, { method: "DELETE", as: admin.as });
    expect(await json(reset)).toMatchObject({
      publicHeader: false,
      customColors: false,
      logoUrl: null,
    });
  });

  it("rejects active XML, external references, invalid images and the size boundary", async () => {
    const { owner, team } = await setupEndpoint("static-only@example.com");
    const upload = (body: Uint8Array): Promise<Response> =>
      request(`/api/teams/${team.id}/branding/logo`, { as: owner.as, method: "PUT", body });
    for (const attack of [
      "<script/>",
      "<foreignObject/>",
      '<g onload="x"/>',
      '<path fill="url(https://example.com)"/>',
      "<style/>",
      "<g>",
    ]) {
      expect((await upload(svg(logo.replace("</svg>", `${attack}</svg>`)))).status).toBe(400);
    }
    for (const body of [
      svg(`<!DOCTYPE svg>${logo}`),
      svg(`<?xml-stylesheet href='test'?>${logo}`),
      svg("text"),
      new Uint8Array(512 * 1024),
    ]) {
      expect((await upload(body)).status).toBe(400);
    }
    const png = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      ),
      (s) => s.charCodeAt(0),
    );
    const first = await readReply(await upload(png), Branding);
    if (!first.logoUrl) throw new Error("Missing PNG logo URL");
    expect(first.logoUrl).toMatch(/\.png$/);
    const webp = Uint8Array.from(
      atob("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA"),
      (s) => s.charCodeAt(0),
    );
    expect((await readReply(await upload(webp), Branding)).logoUrl).toMatch(/\.webp$/);
    expect((await request(first.logoUrl)).status).toBe(404);
  });

  it("only supplies a theme after consuming valid state for this connection", async () => {
    const ctx = await setupEndpoint("branded-callback@example.com");
    await fill(ctx);
    await request(`/api/teams/${ctx.team.id}/branding`, {
      method: "PUT",
      json: palette,
      as: ctx.owner.as,
    });
    const { state } = await authorize(ctx);
    const callback = `/${ctx.team.id}/${ctx.connection.id}/api/callback?error=denied&state=${state}`;
    const location = (await request(callback)).headers.get("location")!;
    expect(location).toMatch(/\/connect\/done\?brand=[a-z0-9]{32}$/);
    expect(location).not.toContain(ctx.team.id);
    expect((await request(callback)).headers.get("location")).not.toContain("brand=");
  });
});

describe("list sharing", () => {
  it("returns only creators and authorized viewers with no private fields or cross-team rows", async () => {
    const { teamId, member, admin, outsider } = await teamWithRoles("viewers");
    const base = `/api/teams/${teamId}`;
    const id = defaultGatewayId(teamId);
    const second = await createGateway(base, admin.as, "Clients");
    const read = (ids: string, as = member.as): Promise<Response> =>
      request(`${base}/sharing?kind=gateways&ids=${ids}`, { as });
    const response = await read(`${id},${second}`);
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
    const after = Sharing.parse(await json(await read(second)));
    expect(after.items[0]?.owner).toBeNull();
    expect(after.memberCount).toBe(2);
    expect((await read(id, outsider.as)).status).toBe(404);
    expect((await read(Array(101).fill(id).join(","))).status).toBe(400);
    const foreign = await setupEndpoint("foreign@example.com");
    expect((await read(`${id},${defaultGatewayId(foreign.team.id)}`)).status).toBe(404);
    const { integration } = await addEndpoint(foreign, { connectionId: null });
    const { record } = await createKey(foreign);
    for (const { kind, item } of [
      { kind: "connections", item: foreign.connection },
      { kind: "integrations", item: integration },
      { kind: "keys", item: record },
    ]) {
      const res = await request(
        `/api/teams/${foreign.team.id}/sharing?kind=${kind}&ids=${item.id}`,
        { as: foreign.owner.as },
      );
      const value = await json(res);
      expect(Sharing.parse(value)).toMatchObject({
        scope: "personal",
        memberCount: 1,
        items: [{ id: item.id, owner: { name: "Ivy Integrator" } }],
      });
      expect(JSON.stringify(value)).not.toMatch(/sgw_|secret|keyHash|keyEnc/i);
    }
  });
});
