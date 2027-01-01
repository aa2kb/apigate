import { z } from "@hono/zod-openapi";

import { IntegrationId, KeyId, TeamParams } from "./schema-fields";
import { GatewayQuery } from "./schemas-analytics";

const MAX_OFFSET = 1_000_000;

const MAX_PUBLIC_KEY_LENGTH = 2048;

export const labels = ["id", "firstName", "lastName", "displayName", "email"] as const;
export type Field = (typeof labels)[number];
const text = z.string();
const number = z.number();
const flag = z.boolean();
const path = text.regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,39}(?:\.[a-zA-Z][a-zA-Z0-9_-]{0,39}){0,3}$/);
const mapping = z.object({ from: z.enum(["jwt", "header", "query", "body"]), path }).strict();
export type Mapping = z.infer<typeof mapping>;
const fields = z
  .object({
    id: mapping.optional(),
    firstName: mapping.optional(),
    lastName: mapping.optional(),
    displayName: mapping.optional(),
    email: mapping.optional(),
  })
  .strict();
export const rule = z
  .object({
    automatic: flag,
    kind: z.enum(["person", "service"]),
    server: z
      .object({
        keyId: KeyId,
        namespace: text.regex(/^[\w.-]{1,80}$/),
        overwritesClientInput: z.literal(true),
      })
      .strict()
      .optional(),
    jwt: z
      .object({
        header: text.regex(/^x-[a-zA-Z0-9-]{1,60}$/i),
        issuer: z.url().max(256),
        audience: text.trim().min(1).max(128),
        publicKey: text.max(MAX_PUBLIC_KEY_LENGTH),
      })
      .strict()
      .optional(),
    fields,
  })
  .strict();
export type Rule = z.infer<typeof rule>;
export const empty: Rule = { automatic: true, kind: "person", fields: {} };
export const save = z.object({ revision: number.int().nonnegative(), rule });
export const preview = z.object({ rule });
export const sample = z.object({
  sample: z.array(z.object({ field: text, source: text, value: text })),
});
const change = z.object({ at: number, by: text, details: text });
export type Change = z.infer<typeof change>;
export const settings = z.object({
  revision: number,
  rule,
  reviewed: number,
  status: text,
  history: z.array(change),
  logging: flag,
  keys: z.array(z.object({ id: text, name: text })),
});
export type Settings = z.infer<typeof settings>;
export const listQuery = GatewayQuery.extend({
  integrationId: IntegrationId.optional(),
  q: text.max(100).optional(),
  offset: z.coerce.number().int().min(0).max(MAX_OFFSET).optional(),
});
export const params = TeamParams.extend({ profileId: text.regex(/^usr_[0-9a-f]{64}$/) });
export const filters = z.object({
  section: z.enum(["profile", "totals", "trend", "activity"]).optional(),
  offset: z.coerce.number().int().min(0).max(MAX_OFFSET).optional(),
  range: z.enum(["24h", "7d"]).optional(),
  errorsOnly: z.enum(["true", "false"]).optional(),
});
export const retention = z.object({ days: z.union([z.literal(1), z.literal(7)]) });
const scope = z.object({ gatewayId: text, gateway: text, endpointId: text, endpoint: text });
const profile = z.object({
  profileId: text,
  id: text,
  kind: text,
  namespace: text,
  firstName: text,
  lastName: text,
  displayName: text,
  email: text,
  first: number,
  last: number,
  scopes: z.array(scope),
  sources: z.array(z.object({ endpoint: text, field: text, source: text, at: number })),
});
export const directory = z.object({
  users: z.array(profile),
  next: number.nullable(),
  days: number,
});
export const detail = z.object({
  user: profile,
  days: number,
  requests: number,
  errorRate: number,
  average: number,
  endpoints: number,
  trend: z.array(z.object({ at: number, count: number, errors: number })),
  activity: z.array(scope.extend({ at: number, route: text, status: number, ms: number })),
});
export type Profile = z.infer<typeof profile>;
export type Directory = z.infer<typeof directory>;
export type Detail = z.infer<typeof detail>;
