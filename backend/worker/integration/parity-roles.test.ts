import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { readReply } from "../test/read-reply";
import { request } from "../test/request";
import { teamWithRoles } from "../test/team";

vi.mock("../email/send", async () => (await import("../test/fake-email")).fakeEmailModule());

const METHODS = ["get", "post", "put", "patch", "delete"] as const;
/** Deleting the team goes last: everything else needs it. */
const LAST = "DELETE /api/teams/{teamId}";
const SAMPLE: Record<string, string> = {
  profileId: `usr_${"0".repeat(64)}`,
  userId: `us_${"0".repeat(16)}`,
  integrationId: `in_${"0".repeat(16)}`,
  connectionId: `cn_${"0".repeat(16)}`,
  invitationId: `iv_${"0".repeat(16)}`,
  gatewayId: `gw_${"0".repeat(16)}`,
  keyId: `gk_${"0".repeat(16)}`,
  domainId: `dm_${"0".repeat(16)}`,
  file: "none.png",
  path: "me",
};

/**
 * Who gets which status on every documented operation, with no body and unknown sub-resource ids, so only the
 * outsider/role/validation order shows. A migration step must not change it by accident.
 * After an intended change: `pnpm exec vitest run --project worker parity-roles -u` and review the diff.
 */
describe("parity: access by role", () => {
  it("answers every operation as before", async () => {
    const team = await teamWithRoles("parity");
    const pathItems = z.record(z.string(), z.record(z.string(), z.unknown()));
    const response = await request("/api/openapi.json");
    const doc = await readReply(response, z.object({ paths: pathItems }));
    const operations = Object.entries(doc.paths).flatMap(([path, item]) =>
      METHODS.filter((m) => m in item).map((m) => `${m.toUpperCase()} ${path}`),
    );
    expect(operations).toContain(LAST);

    const callers = {
      anonymous: undefined,
      outsider: team.outsider.as,
      member: team.member.as,
      admin: team.admin.as,
      owner: team.owner.as,
    };
    const lines: string[] = [];
    for (const operation of [...operations.filter((o) => o !== LAST), LAST]) {
      const [method, template] = operation.split(" ");
      if (!method || !template) throw new Error("Missing route or method");
      const path = template.replaceAll(/\{(\w+)\}/g, (_, name: string) =>
        name === "teamId" ? team.teamId : SAMPLE[name]!,
      );
      const cells: string[] = [];
      for (const [caller, as] of Object.entries(callers)) {
        const { status } = await request(path, { method, ...(as && { as }) });
        cells.push(`${caller} ${status}`);
      }
      lines.push(`${operation} | ${cells.join(" | ")}`);
    }
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("../parity-roles.snapshot.txt");
  }, 30_000);
});
