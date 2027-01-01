import { z } from "@hono/zod-openapi";

import { MAX_NAME_LENGTH, TeamId, IntegrationId, KeyId } from "./schema-fields";

const GatewayId = z
  .string()
  .regex(/^gw_[a-z0-9]{16}$/)
  .openapi({ example: "gw_k3j9x2ab45678901" });
const name = z.string().trim().min(1).max(MAX_NAME_LENGTH);
const ids = (type: z.ZodString): z.ZodArray<z.ZodString> =>
  z.array(type).refine((a) => new Set(a).size === a.length, "Choose each resource once.");
export const Params = z.object({ teamId: TeamId, gatewayId: GatewayId });
export const Create = z
  .object({ name, endpointIds: ids(IntegrationId).optional(), keyIds: ids(KeyId).optional() })
  .strict();
export const Update = Create.partial().refine(
  (v) => Object.keys(v).length > 0,
  "Supply at least one change.",
);
export const Assign = z.object({ gatewayIds: ids(GatewayId) }).strict();
export const Gateway = z
  .object({
    id: GatewayId,
    teamId: TeamId,
    name,
    slug: z.string(),
    host: z.string(),
    primaryHost: z.string(),
    isDefault: z.boolean(),
    createdAt: z.number(),
    endpointIds: z.array(IntegrationId),
    keyIds: z.array(KeyId),
  })
  .openapi("Gateway");
const node = z.object({ id: z.string(), name: z.string() });
export const Network = z
  .object({
    gateways: z.array(Gateway),
    endpoints: z.array(
      node.extend({ routePath: z.string().nullable(), connectionId: z.string().nullable() }),
    ),
    keys: z.array(
      node.extend({ integrationId: IntegrationId.nullable(), expiresAt: z.number().nullable() }),
    ),
    auth: z.array(node),
  })
  .openapi("GatewayRelationships");
