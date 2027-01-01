import { expect, it, vi } from "vitest";

import { cliShapes } from "../../../backend/worker/test/cli-shapes";
import { teamWithRoles } from "../../../backend/worker/test/team";
import type { CliResult } from "../cli-result";
import { newToken } from "../new-token";
import { TestCli } from "../test-cli";

vi.mock("../../../backend/worker/email/send", async () =>
  (await import("../../../backend/worker/test/fake-email")).fakeEmailModule(),
);

type Run = (...argv: string[]) => Promise<CliResult>;
type GatewayIds = { gatewayId: string; keyId: string };

async function runAs(authorization: string, teamId: string): Promise<Run> {
  const cli = new TestCli({ env: { APIGATE_TOKEN: await newToken(authorization) } });
  return async (...argv) => cli.run(...argv, "--team", teamId);
}

async function createGateway(run: Run): Promise<GatewayIds & { slug: string }> {
  const key = await run("keys", "create", "--name", "reporter");
  const keyId = key.read(cliShapes.key).record.id;
  const ids = ["--key-ids", JSON.stringify([keyId]), "--endpoint-ids", "[]"];
  const created = await run("gateways", "create", "--name", "Partners", ...ids);
  expect(created.err).toBe("");
  const { id, keyIds, slug } = created.read(cliShapes.gateway);
  expect(keyIds).toEqual([keyId]);
  return { gatewayId: id, keyId, slug };
}

it("creates, edits and filters gateways through real CLI arguments", async () => {
  const { owner, teamId } = await teamWithRoles("cli-gateways");
  const run = await runAs(owner.as, teamId);
  const list = await run("gateways", "list");
  const [primary] = list.read(cliShapes.gateways);
  const { gatewayId, keyId, slug } = await createGateway(run);
  const renamed = await run("gateways", "update", gatewayId, "--name", "External");
  expect(renamed.json()).toHaveProperty("keyIds", [keyId]);
  const filter = ["--gateway-id", gatewayId];
  const domains = await run("domains", "list", ...filter);
  const { gatewayOrigin, nextAllowedAt, slug: name, ...custom } = domains.read(cliShapes.domains);
  expect(name).toBe(slug);
  const address = await run("domains", "address", ...filter);
  const { teamHost } = custom;
  expect(address.json()).toEqual({ slug, gatewayOrigin, nextAllowedAt, teamHost });
  const customDomains = await run("domains", "custom", ...filter);
  expect(customDomains.json()).toEqual(custom);
  const moved = await run("keys", "gateways", keyId, "--gateway-ids", JSON.stringify([primary.id]));
  expect(moved.code).toBe(0);
});

it("shows a gateway to members without its keys, and not to outsiders", async () => {
  const { member, outsider, owner, teamId } = await teamWithRoles("cli-gateway-roles");
  const { gatewayId, keyId } = await createGateway(await runAs(owner.as, teamId));
  const network = ["gateways", "network", "--gateway-id", gatewayId];
  const ownerRun = await runAs(owner.as, teamId);
  const list = await ownerRun("gateways", "list");
  const [primary] = list.read(cliShapes.gateways);
  await ownerRun("keys", "gateways", keyId, "--gateway-ids", JSON.stringify([primary.id]));
  const memberRun = await runAs(member.as, teamId);
  const shown = await memberRun(...network);
  expect(shown.json()).toMatchObject({ gateways: [{ name: "Partners", keyIds: [] }] });
  const denied = await memberRun("gateways", "update", gatewayId, "--name", "Forbidden");
  expect(denied.code).toBe(3);
  const outsiderRun = await runAs(outsider.as, teamId);
  const hidden = await outsiderRun(...network);
  expect(hidden.code).toBe(1);
});
