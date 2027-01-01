import { SignJWT, generateKeyPair, exportSPKI } from "jose";
import type { GenerateKeyPairResult } from "jose";
import { afterEach, expect, it, vi } from "vitest";

import type { Rule } from "../../schemas-identity";
import { createIdentityTeam } from "../../test/identity-team";
import type { IdentityTeam } from "../../test/identity-team";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());
afterEach(() => vi.restoreAllMocks());

type Issue = {
  issuer?: string;
  audience?: string;
  ttl?: string;
  signer?: GenerateKeyPairResult["privateKey"];
};
type TokenTeam = IdentityTeam & {
  second: string;
  issueToken: (issue?: Issue) => Promise<string>;
};

const issuer = "https://issuer.example.org";
const audience = "reports";
const header = "X-Identity-Token";

/** A team whose two endpoints trust signed tokens: one finds the ID itself, the other maps ID and last name. */
async function createTokenTeam(): Promise<TokenTeam> {
  const team = await createIdentityTeam("claims");
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwt = { header, issuer, audience, publicKey: await exportSPKI(publicKey) };
  const rule: Rule = { automatic: true, jwt, kind: "person", fields: {} };
  expect((await team.saveRule(team.endpointId, rule)).status).toBe(200);
  const second = await team.createEndpoint();
  const fields: Rule["fields"] = {
    id: { from: "jwt", path: "sub" },
    lastName: { from: "jwt", path: "family_name" },
  };
  const saved = await team.saveRule(second, { ...rule, automatic: false, fields });
  expect(saved.status).toBe(200);
  const issueToken = (issue: Issue = {}): Promise<string> =>
    new SignJWT({ family_name: "Synthetic" })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(issue.issuer ?? issuer)
      .setAudience(issue.audience ?? audience)
      .setSubject("1234")
      .setExpirationTime(issue.ttl ?? "2h")
      .sign(issue.signer ?? privateKey);
  return { ...team, second, issueToken };
}

it("verifies issuer, subject, audience, expiration and signature without changing access", async () => {
  const team = await createTokenTeam();
  const { endpointId, second, callEndpoint, listTeamUsers, issueToken } = team;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok"));
  const { privateKey: signer } = await generateKeyPair("RS256");
  const refused = [
    "malformed",
    await issueToken({ issuer: "https://other.example" }),
    await issueToken({ audience: "wrong" }),
    await issueToken({ ttl: "-2h" }),
    await issueToken({ signer }),
  ];
  for (const token of refused) {
    const reply = await callEndpoint(endpointId, { headers: { [header]: token } });
    expect(reply.status).toBe(200);
  }
  expect(await listTeamUsers()).toHaveLength(0);
  const valid = { [header]: await issueToken() };
  await callEndpoint(endpointId, { headers: valid });
  await callEndpoint(second, { headers: valid });
  expect(await listTeamUsers()).toMatchObject([{ id: "1234", lastName: "Synthetic" }]);
});
