import type { Context } from "hono";

import type { Snapshot } from "../directory/snapshot";
import { isAppHost } from "../gateway/is-app-host";
import { routeCall } from "../gateway/route-call";
import { defaultGatewayId } from "../lib/default-gateway-id";
import { apiError } from "../lib/errors";
import { hostOf } from "../lib/host-of";
import type { AppEnv } from "../types";
import { findAlias } from "./find-alias";
import { readSnapshot } from "./read-snapshot";
import { snapshotSource } from "./snapshot-source";

const CANONICAL_PATH = /^\/in_[0-9a-z]{16}\/api\/router(\/.*)?$/;
const LEGACY_PATH = /^\/(tm_[a-z0-9]{16})\/in_[a-z0-9]{16}\/api\/router(\/.*)?$/;

const notFoundAnswer = (c: Context<AppEnv>): Response =>
  c.json(apiError("not_found", "Not found"), 404);

async function serveSnapshot(c: Context<AppEnv>, snapshot: Snapshot): Promise<Response> {
  return routeCall(c, (teamId, gatewayId, endpointId) =>
    snapshotSource(c.env, snapshot, { teamId, gatewayId, endpointId }),
  );
}

async function handleAppHost(c: Context<AppEnv>): Promise<Response> {
  const teamId = LEGACY_PATH.exec(c.req.path)?.[1];
  if (!teamId) return notFoundAnswer(c);
  const snapshot = await readSnapshot(c.env, `legacy:${teamId}`);
  return snapshot?.teamId === teamId && snapshot.gatewayId === defaultGatewayId(teamId)
    ? serveSnapshot(c, snapshot)
    : notFoundAnswer(c);
}

async function handleGatewayHost(c: Context<AppEnv>, host: string): Promise<Response> {
  const snapshot = await readSnapshot(c.env, host);
  if (!snapshot) return notFoundAnswer(c);
  c.set("hostGatewayId", snapshot.gatewayId);
  c.set("hostTeamId", snapshot.teamId);
  const { path, method } = c.req;
  if (CANONICAL_PATH.test(path)) return serveSnapshot(c, snapshot);
  const alias = findAlias(snapshot, { path, method });
  if (!alias) return notFoundAnswer(c);
  c.set("alias", alias);
  return serveSnapshot(c, snapshot);
}

/** Answers a gateway call from one coherent snapshot, including route aliases. */
export async function handleCall(c: Context<AppEnv>): Promise<Response> {
  const host = hostOf(c.req.url);
  const isLocalApp = c.env.UNKNOWN_HOSTS !== "reject" && host === "127.0.0.1";
  return isLocalApp || isAppHost(host, c.env) ? handleAppHost(c) : handleGatewayHost(c, host);
}
