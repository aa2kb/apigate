import type { Decisions } from "../../db/schema";
import { buildTree } from "../services/discovery/build-tree";
import type { Tree } from "../services/discovery/tree";
import { discoveryRow } from "./discovery-row";

const BUSY = { requests: 90, successes: 90, errors: 0, timed: 72, duration_sum: 720 };
const ENDPOINTS = [
  { id: "a", name: "Accounts" },
  { id: "b", name: "Cases" },
];
const ROWS = [
  discoveryRow("/users/12"),
  discoveryRow("/users/82", { gateway: "partners", ...BUSY }),
  discoveryRow("/users/12", { method: "POST" }),
  discoveryRow("/users/12", { endpoint: "b" }),
  discoveryRow("/internal/action"),
  discoveryRow("/inbox/send"),
];

export const SAMPLE_TEAM = "tm_1234567890123456";

/** The tree of two endpoints with user routes, and two routes of the first that belong to no group. */
export async function sampleTree(state: Decisions, gatewayId?: string): Promise<Tree> {
  return buildTree({ teamId: SAMPLE_TEAM, gatewayId, rules: [], state }, ENDPOINTS, ROWS);
}
