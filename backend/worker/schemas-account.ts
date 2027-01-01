import { z } from "@hono/zod-openapi";

import { Role, IntegrationId, UserId, TokenId, Time, MAX_NAME_LENGTH } from "./schema-fields";

const MAX_EMAIL_LENGTH = 254;

export const TeamNameBody = z
  .object({ name: z.string().trim().min(1).max(MAX_NAME_LENGTH) })
  .openapi("TeamName");

export const RoleBody = z.object({ role: Role }).openapi("RoleChange");

export const InviteBody = z
  .object({
    email: z.email().max(MAX_EMAIL_LENGTH),
    role: z.enum(["admin", "member"]).default("member"),
  })
  .openapi("InviteRequest");

export const RevealedKeySchema = z.object({ key: z.string() }).openapi("RevealedGatewayKey");

export const CreateKeyBody = z
  .object({
    name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
    integrationId: IntegrationId.nullable().default(null),
    expiresAt: Time.nullable().default(null),
  })
  .openapi("CreateGatewayKey");

export const ApiTokenSchema = z
  .object({
    id: TokenId,
    userId: UserId,
    name: z.string(),
    prefix: z.string(),
    createdAt: Time,
    expiresAt: Time.nullable(),
    lastUsedAt: Time.nullable(),
  })
  .openapi("ApiToken");

export const CreateApiTokenBody = z
  .object({
    name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
    expiresAt: Time.nullable().default(null),
  })
  .openapi("CreateApiToken");

export const CreatedApiTokenSchema = z
  .object({
    token: z.string().openapi({
      description:
        "Shown once. Send as Authorization: Bearer <token>, or set APIGATE_TOKEN for the CLI.",
    }),
    record: ApiTokenSchema,
  })
  .openapi("CreatedApiToken");
