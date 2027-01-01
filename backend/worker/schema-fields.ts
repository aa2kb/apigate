import { z } from "@hono/zod-openapi";

const id = (prefix: string, example: string): z.ZodString =>
  z
    .string()
    .regex(new RegExp(`^${prefix}_[0-9a-z]{16}$`))
    .openapi({ example });

export const TeamId = id("tm", "tm_8f2k3j9d0s1a7q4w");
export const IntegrationId = id("in", "in_3jd9s0a8f7g6h5k4");
export const ConnectionId = z
  .string()
  .regex(/^(cn|in)_[0-9a-z]{16}$/)
  .openapi({
    example: "cn_7h2k9s3d8f1g5j4l",
    description:
      "cn_… for connections created now; in_… for a connection that came from an endpoint created before connections existed",
  });
export const InvitationId = id("ti", "ti_0a9s8d7f6g5h4j3k");
export const KeyId = id("gk", "gk_1q2w3e4r5t6y7u8i");
export const UserId = id("us", "us_z9x8c7v6b5n4m3l2");
export const TokenId = id("at", "at_5t4r3e2w1q0p9o8i");
export const Time = z
  .number()
  .int()
  .openapi({ description: "Epoch milliseconds", example: 1_796_400_000_000 });

export const TokenParams = z.object({ tokenId: TokenId });
export const TeamParams = z.object({ teamId: TeamId });
export const IntegrationParams = z.object({ teamId: TeamId, integrationId: IntegrationId });
export const ConnectionParams = z.object({ teamId: TeamId, connectionId: ConnectionId });
export const MemberParams = z.object({ teamId: TeamId, userId: UserId });
export const TeamInvitationParams = z.object({ teamId: TeamId, invitationId: InvitationId });
export const InvitationParams = z.object({ invitationId: InvitationId });
export const KeyParams = z.object({ teamId: TeamId, keyId: KeyId });
export const CallbackQuery = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
  error_description: z.string().optional(),
});

export const MAX_NAME_LENGTH = 80;

export const Role = z.enum(["owner", "admin", "member"]);
export const HealthSchema = z
  .object({ status: z.enum(["ok", "degraded"]), database: z.boolean() })
  .openapi("Health");
