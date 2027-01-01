import { z } from "@hono/zod-openapi";

const MAX_IDS_LENGTH = 1999;

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const colors = {
  accentColor: color.openapi({ example: "#2563eb" }),
  headerBackground: color.openapi({ example: "#171717" }),
  headerText: color.openapi({ example: "#ffffff" }),
};
export const ThemeInput = z
  .object({
    publicHeader: z.boolean(),
    ...colors,
    customColors: z
      .boolean()
      .optional()
      .describe("Set false for stock colours. Defaults to true on save."),
  })
  .strict()
  .openapi("TeamThemeInput");
export const PublicTheme = z
  .object({
    publicHeader: z.boolean(),
    customColors: z.boolean(),
    ...colors,
    logoUrl: z.string().nullable(),
  })
  .openapi("PublicTheme");
export const Branding = z
  .object({
    ...PublicTheme.shape,
    can: z.object({ edit: z.boolean() }),
  })
  .openapi("TeamBranding");
export const BrandParams = z.object({ brandId: z.string().regex(/^[a-z0-9]{32}$/) });
export const LogoParams = z.object({ file: z.string().regex(/^[a-z0-9]{32}\.(png|webp|svg)$/) });
export const SharingQuery = z.object({
  kind: z
    .enum(["integrations", "connections", "groups", "keys", "gateways"])
    .openapi({ example: "integrations" }),
  ids: z
    .string()
    .max(MAX_IDS_LENGTH)
    .regex(/^[a-z]{2}_[a-z0-9]{16}(,[a-z]{2}_[a-z0-9]{16}){0,99}$/)
    .openapi({
      description: "1 to 100 comma-separated resource ids of the same kind",
      example: "in_3jd9s0a8f7g6h5k4",
    }),
});
const Person = z.object({ userId: z.string(), name: z.string(), imageUrl: z.string().nullable() });
export const Sharing = z
  .object({
    scope: z.enum(["personal", "shared"]),
    memberCount: z.number().int(),
    members: z.array(Person).max(5),
    items: z.array(z.object({ id: z.string(), owner: Person.nullable() })),
  })
  .openapi("ResourceSharing");
