import { expect } from "vitest";

import { readReply } from "../../backend/worker/test/read-reply";
import { replyShapes } from "../../backend/worker/test/reply-shapes";
import { request } from "../../backend/worker/test/request";
import { teamWithRoles } from "../../backend/worker/test/team";
import type { TeamPeople } from "../../backend/worker/test/team";
import { newToken } from "./new-token";
import { TestCli } from "./test-cli";

type TeamEndpoint = {
  readonly id: string;
  readonly memberCli: TestCli;
  readonly ownerCli: TestCli;
  readonly people: TeamPeople;
};

/** A team with one endpoint, and a CLI for its owner and for a member. */
export async function teamEndpoint(tag: string): Promise<TeamEndpoint> {
  const people = await teamWithRoles(tag);
  const { member, owner, teamId } = people;
  const created = await request(`/api/teams/${teamId}/integrations`, {
    as: owner.as,
    method: "POST",
    json: { connectionId: null, upstreamUrl: "https://api.acme.test/test" },
  });
  expect(created.status).toBe(201);
  const { id } = await readReply(created, replyShapes.created);
  const cliFor = async (authorization: string): Promise<TestCli> =>
    new TestCli({ env: { APIGATE_TEAM: teamId, APIGATE_TOKEN: await newToken(authorization) } });
  return { id, memberCli: await cliFor(member.as), ownerCli: await cliFor(owner.as), people };
}
