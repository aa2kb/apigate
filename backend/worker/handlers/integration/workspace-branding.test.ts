import { expect, it, vi } from "vitest";

import { Branding, PublicTheme } from "../../schemas-workspace";
import { authorize, fill, setupEndpoint } from "../../test/endpoint";
import { sentEmails } from "../../test/fake-email";
import { readReply } from "../../test/read-reply";
import { request } from "../../test/request";
import { teamWithRoles } from "../../test/team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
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

type ThemeTeam = Awaited<ReturnType<typeof teamWithRoles>>;
async function verifyBrandingRules({
  teamId,
  member,
  admin,
  outsider,
}: ThemeTeam): Promise<string> {
  const base = `/api/teams/${teamId}`;
  const getBranding = (as: string): Promise<Response> => request(`${base}/branding`, { as });
  const saveBranding = (data: object, as = admin.as): Promise<Response> =>
    request(`${base}/branding`, { as, method: "PUT", json: data });
  const upload = (body: Uint8Array, as = admin.as): Promise<Response> =>
    request(`${base}/branding/logo`, { as, method: "PUT", body });
  expect(Branding.parse(await json(await getBranding(member.as)))).toMatchObject({
    customColors: false,
    publicHeader: false,
    logoUrl: null,
    can: { edit: false },
  });
  expect((await getBranding(outsider.as)).status).toBe(404);
  expect((await saveBranding(palette, member.as)).status).toBe(403);
  expect((await upload(svg(logo), member.as)).status).toBe(403);
  expect((await saveBranding({ ...palette, headerText: "#123455" })).status).toBe(400);
  expect((await saveBranding({ ...palette, accentColor: "red" })).status).toBe(400);
  expect((await saveBranding({ ...palette, logoUrl: "external" })).status).toBe(400);
  expect(
    (await saveBranding({ ...palette, customColors: false, headerBackground: "#ffffff" })).status,
  ).toBe(400);
  const saved = Branding.parse(await json(await saveBranding(palette)));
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
  return url;
}

async function checkBrandedMail({ teamId, owner }: ThemeTeam, url: string): Promise<string> {
  const base = `/api/teams/${teamId}`;
  expect(
    (
      await request(`${base}/invitations`, {
        as: owner.as,
        method: "POST",
        json: { email: "themed@example.com", role: "member" },
      })
    ).status,
  ).toBe(201);
  const mail = sentEmails.at(-1);
  if (!mail) throw new Error("Expected an invitation");
  for (const part of [url, "#efab45", "#123456", "#ffffff", "color:#000000"]) {
    expect(mail.html).toContain(part);
  }
  const brand = /brand=([a-z0-9]{32})/.exec(mail.text)?.[1];
  if (!brand) throw new Error("Expected a brand in the invitation");
  const path = `/api/branding/${brand}`;
  const published = await json(await request(path));
  expect(PublicTheme.strict().parse(published)).toMatchObject({
    logoUrl: url,
    publicHeader: true,
    accentColor: "#efab45",
  });
  expect(JSON.stringify(published)).not.toContain(teamId);
  return path;
}
it("validates colours and applies header, logo and accent to team mail and scoped public links", async () => {
  const people = await teamWithRoles("theme");
  const { teamId, admin, owner } = people;
  const url = await verifyBrandingRules(people);
  const path = await checkBrandedMail(people, url);
  const base = `/api/teams/${teamId}`;
  const getBranding = (as: string): Promise<Response> => request(`${base}/branding`, { as });
  const saveBranding = (data: object, as = admin.as): Promise<Response> =>
    request(`${base}/branding`, { as, method: "PUT", json: data });
  await saveBranding({ ...palette, publicHeader: false });
  expect(await json(await request(path))).toMatchObject({
    logoUrl: null,
    publicHeader: false,
    accentColor: "#efab45",
  });
  expect((await request(`${base}/branding/logo`, { method: "DELETE", as: owner.as })).status).toBe(
    200,
  );
  expect((await request(url)).status).toBe(404);
  expect(await json(await getBranding(admin.as))).toMatchObject({
    customColors: true,
    logoUrl: null,
  });
  const stock = await json(await saveBranding({ ...palette, customColors: false }));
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
    (character) => character.codePointAt(0) ?? 0,
  );
  const first = await readReply(await upload(png), Branding);
  if (!first.logoUrl) throw new Error("Missing PNG logo URL");
  expect(first.logoUrl).toMatch(/\.png$/);
  const webp = Uint8Array.from(
    atob("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA"),
    (character) => character.codePointAt(0) ?? 0,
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
  const location = (await request(callback)).headers.get("location");
  expect(location).toMatch(/\/connect\/done\?brand=[a-z0-9]{32}$/);
  expect(location).not.toContain(ctx.team.id);
  expect((await request(callback)).headers.get("location")).not.toContain("brand=");
});
