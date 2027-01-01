import { z } from "@hono/zod-openapi";

import { MAX_NAME_LENGTH } from "./schema-fields";

export const CreateConnectionBody = z
  .object({
    name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
    provider: z.enum(["oauth2", "api_key", "bearer", "basic"]).optional().openapi({
      description:
        "oauth2 (default) needs a sign-in. api_key (secret in the header named in providerConfig.headerName), bearer (secret is the token) and basic (clientId is the user name, clientSecret the password) are ready at once. All saved credentials need providerConfig.apiBaseUrl: the only destination they are sent to",
    }),
    clientId: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .openapi({ description: "OAuth client ID, or the user name for basic" }),
    clientSecret: z.string().min(1).max(500).optional().openapi({
      description:
        "OAuth client secret, API key, token or password (write-only; rotate by sending a new one)",
    }),
    providerConfig: z.record(z.string(), z.string().max(500)).nullable().optional().openapi({
      description:
        "OAuth: authorizeUrl, tokenUrl, apiBaseUrl (the allowed upstream URL), scope, clientAuth, apiKeyHeader, testPath. api_key, bearer, basic: apiBaseUrl, and headerName for api_key",
    }),
  })
  .openapi("CreateConnection");

export const UpdateConnectionBody = z
  .object({
    name: z.string().trim().min(1).max(MAX_NAME_LENGTH).optional(),
    clientId: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .openapi({ description: "OAuth client ID, or the user name for basic" }),
    clientSecret: z.string().min(1).max(500).optional().openapi({
      description:
        "OAuth client secret, API key, token or password (write-only). For a saved credential this rotates it without any sign-in",
    }),
    providerConfig: z.record(z.string(), z.string().max(500)).nullable().optional().openapi({
      description:
        "OAuth: authorizeUrl, tokenUrl, apiBaseUrl (the allowed upstream URL), scope, clientAuth, apiKeyHeader, testPath. api_key, bearer, basic: apiBaseUrl, and headerName for api_key",
    }),
  })
  .openapi("UpdateConnection");

export const ProviderSchema = z
  .object({
    id: z.string(),
    label: z.string(),
    fields: z.array(
      z.object({
        name: z.string(),
        label: z.string(),
        type: z.enum(["text", "secret", "url"]),
        required: z.boolean(),
        help: z.string().optional(),
        placeholder: z.string().optional(),
      }),
    ),
  })
  .openapi("Provider");

export const AuthorizeSchema = z
  .object({
    authorizeUrl: z.string(),
    expiresAt: z.number().int().openapi({ description: "When the link stops working (epoch ms)" }),
  })
  .openapi("Authorize");

export const TestResultSchema = z
  .object({ ok: z.boolean(), status: z.number().int(), body: z.unknown() })
  .openapi("ConnectionTest");
