/** Request and response schemas for team domains and custom domains (docs/team-domains.md). */
import { z } from "@hono/zod-openapi";

import { TeamId } from "./schema-fields";

const MAX_HOSTNAME_LENGTH = 253;

const MAX_SLUG_LENGTH = 63;

const Time = z.number().int().openapi({ description: "Epoch milliseconds" });
export const DomainId = z
  .string()
  .regex(/^td_[0-9a-z]{16}$/)
  .openapi({ example: "td_4h5j6k7l8z9x0c1v" });

export const DomainParams = z.object({ teamId: TeamId, domainId: DomainId });

export const CustomDomainSchema = z
  .object({
    id: DomainId,
    hostname: z.string().openapi({ example: "api.acme.com" }),
    status: z.enum(["pending", "active", "failed"]),
    sslStatus: z.string().nullable().openapi({ description: "Cloudflare certificate status" }),
    errors: z.array(z.string()),
    isPrimary: z.boolean(),
    createdAt: Time,
    checkedAt: Time.nullable(),
  })
  .openapi("CustomDomain");

export const TeamDomainsSchema = z
  .object({
    nextAllowedAt: Time.nullable().describe(
      "Earliest permitted rename in epoch milliseconds, null if available now",
    ),
    slug: z.string().openapi({ example: "k3j9x2ab" }),
    teamHost: z.string().openapi({ example: "k3j9x2ab.apigate.dev" }),
    primaryHost: z.string().openapi({ description: "Host used in router URLs" }),
    gatewayOrigin: z.string().openapi({ example: "https://k3j9x2ab.apigate.dev" }),
    cnameTarget: z.string().openapi({ example: "edge.apigate.dev" }),
    maxCustomDomains: z.number().int(),
    customDomains: z.array(CustomDomainSchema),
  })
  .openapi("TeamDomains");

export const AddressSchema = z
  .object({
    ...TeamDomainsSchema.pick({
      nextAllowedAt: true,
      gatewayOrigin: true,
      slug: true,
      teamHost: true,
    }).shape,
  })
  .openapi("GatewayAddress");
export const CustomDomainsSchema = z
  .object({
    ...TeamDomainsSchema.pick({
      teamHost: true,
      primaryHost: true,
      cnameTarget: true,
      maxCustomDomains: true,
      customDomains: true,
    }).shape,
  })
  .openapi("GatewayCustomDomains");

export const CooldownSchema = z
  .object({
    error: z.object({
      code: z.literal("slug_cooldown"),
      message: z.string(),
      nextAllowedAt: Time,
    }),
  })
  .openapi("AddressCooldown");

export const SlugBody = z
  .object({ slug: z.string().trim().min(1).max(MAX_SLUG_LENGTH) })
  .openapi("TeamSlug");
export const SlugQuery = z.object({ slug: z.string().trim().min(1).max(MAX_SLUG_LENGTH) });
export const SlugCheckSchema = z
  .object({ slug: z.string(), available: z.boolean(), reason: z.string().nullable() })
  .openapi("TeamSlugCheck");

export const AddDomainBody = z
  .object({
    hostname: z
      .string()
      .trim()
      .min(1)
      .max(MAX_HOSTNAME_LENGTH)
      .openapi({ example: "api.acme.com" }),
  })
  .openapi("AddDomain");
