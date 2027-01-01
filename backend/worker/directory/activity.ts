import { z } from "zod";

import { labels } from "../schemas-identity";
import type { collectIdentity } from "../services/identity/collect-identity";

export type Activity = {
  teamId: string;
  endpointId: string;
  gatewayId: string;
  keyId: string;
  connectionId: string | null;
  at: number;
  status: number;
  ms: number;
  identity?: Awaited<ReturnType<typeof collectIdentity>>;
};
export type GatewayEvent = { kind: "activity"; id: string; data: string };
const MAX_STATUS = 599;
const MAX_HINT_LENGTH = 200;
const MAX_HINTS = 16;
const MAX_ROUTE_LENGTH = 1024;
const MAX_VALUE_LENGTH = 4096;

const profileRecord = z.object({
  field: z.enum(labels),
  source: z.string().max(MAX_HINT_LENGTH),
  valueEnc: z.string().max(MAX_VALUE_LENGTH),
});

const profile = z.strictObject({
  profileId: z.string().regex(/^usr_[a-f0-9]{64}$/),
  route: z.string().max(MAX_ROUTE_LENGTH),
  records: z.array(profileRecord).max(labels.length),
});

const identity = z.strictObject({
  revision: z.int().nonnegative(),
  hints: z.array(z.string().max(MAX_HINT_LENGTH)).max(MAX_HINTS),
  profile: profile.nullable(),
});

/**
 * The only shape of an activity that goes on the queue and comes back from it. There is no raw path,
 * key material, request header, token or body in it.
 */
export const activitySchema = z.strictObject({
  teamId: z.string().regex(/^tm_[a-z0-9]{16}$/),
  endpointId: z.string().regex(/^in_[a-z0-9]{16}$/),
  gatewayId: z.string().regex(/^gw_[a-z0-9]{16}$/),
  keyId: z.string().regex(/^gk_[a-z0-9]{16}$/),
  connectionId: z
    .string()
    .regex(/^(cn|in)_[a-z0-9]{16}$/)
    .nullable(),
  at: z.int().positive(),
  ms: z.int().nonnegative(),
  status: z.int().min(100).max(MAX_STATUS),
  identity: identity.optional(),
});

/** Binds a sealed event to this format and version. */
export const ACTIVITY_PURPOSE = "activity-v1";
