import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { expect, it as bare, vi } from "vitest";

import { forwardToExistingApp } from "../../bridge";
import { createKey } from "../../test/endpoint";
import { fakeProvider } from "../../test/fake-provider";
import { connected } from "./connected-proxy";
import { throughProxy } from "./through-proxy";
import { withAnalytics } from "./with-analytics";
import type { Analytics } from "./with-analytics";

vi.mock("../../email/send", async () => (await import("../../test/fake-email")).fakeEmailModule());

const it = bare.extend("upstream", { auto: true }, fakeProvider);

type Team = Awaited<ReturnType<typeof connected>>;
type Send = (log: Analytics, team: Team, call: { path: string; key: string }) => Promise<Response>;

const headersWith = (key: string): HeadersInit => (key ? { authorization: `Bearer ${key}` } : {});

const sendToProxy: Send = async (log, { host }, { path, key }) => {
  const { res, settled } = await throughProxy(log, path, { host, headers: headersWith(key) });
  await res.arrayBuffer();
  await settled();
  return res;
};

/** The Backend still answers the original address, with the team in the path. */
const sendToBackend: Send = async (log, { team }, { path, key }) => {
  const ctx = createExecutionContext();
  const req = new Request(`http://127.0.0.1:5188/${team.id}${path}`, { headers: headersWith(key) });
  const res = await forwardToExistingApp(req, log.bindings, ctx);
  if (!res) throw new Error("The Backend did not answer");
  await res.arrayBuffer();
  await waitOnExecutionContext(ctx);
  return res;
};

const routers: readonly (readonly [string, Send])[] = [
  ["Proxy", sendToProxy],
  ["Backend", sendToBackend],
];

/** The status of one call, and the status and key of each line it adds to the request log. */
async function logged(
  send: Send,
  team: Team,
  call: { path: string; key: string },
): Promise<[number, unknown[]]> {
  const log = withAnalytics();
  const { status } = await send(log, team, call);
  return [status, log.points.map(({ blobs }) => [blobs?.[3], blobs?.[4]])];
}

const missing = "/in_0000000000000000/api/router/x";

it.for(routers)("%s: no line without a key, no endpoint", async ([, send], { upstream }) => {
  const team = await connected(upstream);
  expect(await logged(send, team, { path: missing, key: "" })).toEqual([401, []]);
});

it.for(routers)("%s: no line for a wrong key, no endpoint", async ([, send], { upstream }) => {
  const team = await connected(upstream);
  expect(await logged(send, team, { path: missing, key: "sgw_wrong" })).toEqual([401, []]);
});

it.for(routers)("%s: a line for a limited key, no endpoint", async ([, send], { upstream }) => {
  const team = await connected(upstream);
  const { key, record } = await createKey(team, team.integration.id);
  const line = ["401", record.id];
  expect(await logged(send, team, { path: missing, key })).toEqual([401, [line]]);
});

it.for(routers)("%s: a line for a team-wide key, no endpoint", async ([, send], { upstream }) => {
  const team = await connected(upstream);
  const { key, record } = await createKey(team);
  const line = ["404", record.id];
  expect(await logged(send, team, { path: missing, key })).toEqual([404, [line]]);
});

it.for(routers)("%s: a line without a valid key, real endpoint", async ([, send], { upstream }) => {
  const team = await connected(upstream);
  for (const key of ["", "sgw_wrong"]) {
    const call = { path: `${team.router}/x`, key };
    expect(await logged(send, team, call)).toEqual([401, [["401", ""]]]);
  }
});
