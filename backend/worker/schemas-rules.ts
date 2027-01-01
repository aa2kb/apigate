import { z } from "@hono/zod-openapi";

const MAX_PREVIEW_LENGTH = 65_536;

const MAX_BODY_VALUE_LENGTH = 16_384;

const MAX_BODY_PATH_LENGTH = 300;

const MAX_HEADER_VALUE_LENGTH = 4096;

const RuleSourceField = z.enum(["custom", "id", "time"]).openapi({
  description:
    "Where the value comes from: custom (the value field), id (the request ID, the same in both directions) or time (current time in UTC, ISO 8601)",
});

export const HeaderRuleSchema = z
  .object({
    action: z
      .enum(["set", "remove"])
      .openapi({ description: "set adds or overwrites the header; remove deletes it" }),
    name: z.string().trim().min(1).max(128).openapi({
      description:
        "Header name, matched case-insensitively. Gateway, authentication and transport headers are protected",
      example: "X-Region",
    }),
    value: z
      .string()
      .max(MAX_HEADER_VALUE_LENGTH)
      .default("")
      .openapi({ description: "Custom value (when source is custom)", example: "us-east" }),
    source: RuleSourceField.default("custom"),
  })
  .openapi("HeaderRule");

export const BodyRuleSchema = z
  .object({
    action: z.enum(["replace", "append", "create"]).openapi({
      description:
        "replace changes an existing value; append adds to an existing array; create adds a new key to an existing object",
    }),
    path: z.string().trim().min(1).max(MAX_BODY_PATH_LENGTH).openapi({
      description:
        "Dot path to the value, using keys and array positions, e.g. metadata.tags or items.0.name",
      example: "metadata.requestId",
    }),
    value: z.string().max(MAX_BODY_VALUE_LENGTH).default("").openapi({
      description:
        'Custom value as JSON text (when source is custom): "text" with quotes, 42, true, null, [] or {}',
      example: '"eu"',
    }),
    source: RuleSourceField.default("custom"),
  })
  .openapi("BodyRule");

const DirectionRulesSchema = z.object({
  headers: z.array(HeaderRuleSchema).max(50),
  body: z.array(BodyRuleSchema).max(50),
});

export const TransformSchema = z
  .object({
    request: DirectionRulesSchema.openapi({
      description: "Rules for the request the gateway sends to the origin",
    }),
    response: DirectionRulesSchema.openapi({
      description: "Rules for the response the gateway returns to the caller",
    }),
  })
  .openapi("Transform", {
    description:
      "Header and JSON rules for both directions. Body rules apply in order; non-JSON bodies pass through unchanged",
  });

const PreviewSideSchema = z.object({
  headers: z.record(z.string(), z.string()).openapi({ description: "Header names in lower case" }),
  body: z.string().nullable(),
});
const RuleResultSchema = z.object({
  index: z.number().int().openapi({ description: "Position of the rule in its list" }),
  status: z.enum(["applied", "skipped"]),
  reason: z.string().optional().openapi({ description: "Why a rule was skipped" }),
});

export const TransformPreviewBody = z
  .object({
    direction: z.enum(["request", "response"]).openapi({
      description:
        "request: what the gateway sends to the origin. response: what it returns to the caller",
    }),
    transform: TransformSchema.optional().openapi({
      description: "Rules to try (a draft). The endpoint's saved rules when left out",
    }),
    headers: z
      .record(z.string().max(128), z.string().max(MAX_HEADER_VALUE_LENGTH))
      .optional()
      .openapi({ description: "Sample headers. A standard sample when left out" }),
    body: z
      .string()
      .max(MAX_PREVIEW_LENGTH)
      .optional()
      .openapi({ description: "Sample body as text. A standard sample when left out" }),
    requestId: z
      .string()
      .regex(/^[0-9a-zA-Z]{4,32}$/)
      .optional()
      .openapi({
        description:
          "Use the same request ID for the request and response previews. Generated when left out",
      }),
  })
  .openapi("TransformPreviewRequest");

export const TransformPreviewSchema = z
  .object({
    direction: z.enum(["request", "response"]),
    requestId: z.string().openapi({
      description:
        "The request ID the Request ID rules used: one per call, shared by both directions",
    }),
    time: z.string().openapi({
      description: "The UTC time the Current time rules used (ISO 8601)",
      example: "2026-12-15T10:30:00.000Z",
    }),
    before: PreviewSideSchema,
    after: PreviewSideSchema.openapi({ description: "Credentials are masked and never shown" }),
    results: z.object({ headers: z.array(RuleResultSchema), body: z.array(RuleResultSchema) }),
    issues: z.array(z.object({ where: z.string(), message: z.string() })).openapi({
      description:
        "Rules that are not valid; they are skipped in the preview and refused when saved",
    }),
    note: z.string().nullable(),
  })
  .openapi("TransformPreview");
