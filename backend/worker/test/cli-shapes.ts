import { z } from "zod";

import { AvatarSchema, CreatedKeySchema } from "../schemas";
import { CreatedApiTokenSchema } from "../schemas-account";
import { TeamDomainsSchema } from "../schemas-domains";
import { Gateway } from "../schemas-gateways";

const route = z.looseObject({ id: z.string() });
const endpoint = z.looseObject({
  ungrouped: z.looseObject({ apis: z.tuple([route], route) }),
});
const person = z.looseObject({ profileId: z.string() });
const example = z.object({ source: z.string(), lang: z.string(), label: z.string() });

/** Validate fields consumed by subsequent commands. Preserve extra fields for API comparisons. */
export const cliShapes = {
  avatar: AvatarSchema,
  command: z.object({
    operationId: z.string(),
    "x-cli": z.object({ command: z.string() }),
    "x-codeSamples": z.tuple([example]),
  }),
  cooldown: z.looseObject({ nextAllowedAt: z.number() }),
  discovery: z.looseObject({ enabled: z.boolean(), review: z.unknown() }),
  domains: TeamDomainsSchema.loose(),
  gateway: Gateway,
  gateways: z.tuple([Gateway], Gateway),
  key: CreatedKeySchema,
  logo: z.looseObject({ logoUrl: z.string() }),
  pending: z.looseObject({ endpoints: z.tuple([endpoint], z.unknown()) }),
  token: CreatedApiTokenSchema,
  users: z.looseObject({ users: z.tuple([person], person) }),
  workspaces: z.array(z.looseObject({ name: z.string(), default: z.boolean() })),
} as const;
