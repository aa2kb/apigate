import { expect, it, vi } from "vitest";

import { cliShapes } from "../../../backend/worker/test/cli-shapes";
import { teamWithRoles } from "../../../backend/worker/test/team";
import { assetPart } from "../asset-part";
import { newToken } from "../new-token";
import { TestCli } from "../test-cli";

vi.mock("../../../backend/worker/email/send", async () =>
  (await import("../../../backend/worker/test/fake-email")).fakeEmailModule(),
);

const LOGO = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
);
const COLORS = [
  "--accent-color=#223344",
  "--header-text=#ffffff",
  "--header-background",
  "#000000",
];

type TeamClis = { admin: TestCli; member: TestCli; outsider: TestCli; owner: TestCli };

async function teamClis(tag: string): Promise<TeamClis & { teamId: string }> {
  const { admin, member, outsider, owner, teamId } = await teamWithRoles(tag);
  const cliFor = async ({ as }: { as: string }): Promise<TestCli> =>
    new TestCli({
      env: { APIGATE_TEAM: teamId, APIGATE_TOKEN: await newToken(as) },
      files: { "mark.svg": LOGO },
    });
  return {
    admin: await cliFor(admin),
    member: await cliFor(member),
    outsider: await cliFor(outsider),
    owner: await cliFor(owner),
    teamId,
  };
}

it("shows who can see a gateway to the team only", async () => {
  const { member, outsider, teamId } = await teamClis("cli-sharing");
  const share = ["sharing", "show", "--kind", "gateways", "--ids", `gw_${teamId.slice(3)}`];
  const hidden = await outsider.run(...share);
  expect(hidden.code).toBe(1);
  const shown = await member.run(...share);
  expect(shown.json()).toHaveProperty("memberCount", 3);
});

it("lets admins, not members, change colours and the logo", async () => {
  const { admin, member, owner } = await teamClis("cli-brand");
  const save = ["branding", "set", "--public-header", "false", ...COLORS];
  const denied = await member.run(...save);
  expect(denied.code).toBe(3);
  const saved = await admin.run(...save);
  expect(saved.json()).toMatchObject({ publicHeader: false, accentColor: "#223344" });
  const shown = await member.run("branding", "show");
  expect(shown.json()).toHaveProperty("can.edit", false);
  const setLogo = ["branding", "logo", "set", "--file", "mark.svg"];
  const deniedLogo = await member.run(...setLogo);
  expect(deniedLogo.code).toBe(3);
  const uploaded = await owner.run(...setLogo);
  const file = assetPart(uploaded.read(cliShapes.logo).logoUrl, "file");
  const visitor = new TestCli();
  const downloaded = await visitor.run("branding", "logo", "get", file, "--out", "copy.svg");
  expect(downloaded.code).toBe(0);
  expect(visitor.written["copy.svg"]).toEqual(LOGO);
  const removed = await admin.run("branding", "logo", "delete");
  expect(removed.json()).toHaveProperty("logoUrl", null);
  const reset = await owner.run("branding", "reset");
  expect(reset.json()).toHaveProperty("customColors", false);
});

it("refuses reserved names and a second address change within the waiting time", async () => {
  const { admin, member, owner } = await teamClis("cli-address");
  const available = await admin.run("domains", "check-slug", "--slug", "aP1GATE-login");
  expect(available.json()).toHaveProperty("available", false);
  const change = ["domains", "set-slug", "--slug"];
  const reserved = await admin.run(...change, "aP1GATE-login");
  expect(reserved.err).toContain("reserved");
  const denied = await member.run(...change, "norwood-cli");
  expect(denied.code).toBe(3);
  const changed = await owner.run(...change, "norwood-cli");
  const { nextAllowedAt } = changed.read(cliShapes.cooldown);
  const address = await member.run("domains", "address");
  expect(address.json()).toHaveProperty("nextAllowedAt", nextAllowedAt);
  const tooSoon = await admin.run(...change, "norwood-next");
  expect(tooSoon.err).toContain(new Date(nextAllowedAt).toISOString());
});
