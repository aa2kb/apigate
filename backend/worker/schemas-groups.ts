/** Request and response schemas for path groups (docs/path-groups.md). */
import { z } from "@hono/zod-openapi";

import { MAX_NAME_LENGTH, MAX_PATTERN_LENGTH, METHOD_CHOICES } from "./lib/path-groups/model";
import { TeamId } from "./schema-fields";

const Time = z.number().int().openapi({ description: "Epoch milliseconds" });
const GroupId = z
  .string()
  .regex(/^pg_[0-9a-z]{16}$/)
  .openapi({ example: "pg_4k2m9s8d7f6g5h3j" });

export const GroupParams = z.object({ teamId: TeamId, groupId: GroupId });

const Method = z
  .enum(METHOD_CHOICES)
  .default("ANY")
  .openapi({ description: "HTTP method the rule applies to; ANY matches every method" });
const Pattern = z.string().trim().min(1).max(MAX_PATTERN_LENGTH).optional().openapi({
  description: "Path pattern: whole segments only, `{name}` or `*` matches one segment",
  example: "/task/{id}/dessert",
});
const Regex = z.string().trim().min(1).max(MAX_PATTERN_LENGTH).optional().openapi({
  description:
    "Advanced: an anchored, bounded regex such as ^/task/[0-9]{1,8}/dessert$ (each segment a literal or a bounded character class)",
  example: "^/task/[0-9]{1,8}/dessert$",
});
const oneRule = (rule: { pattern?: string | undefined; regex?: string | undefined }): boolean =>
  (rule.pattern === undefined) !== (rule.regex === undefined);
const oneRuleMessage = { message: "Send exactly one of pattern or regex" };

export const GroupSchema = z
  .object({
    id: GroupId,
    name: z.string(),
    method: z.enum(METHOD_CHOICES),
    kind: z.enum(["pattern", "regex"]),
    pattern: z
      .string()
      .openapi({ description: "The path pattern, or the regex when kind is regex" }),
    appliesFrom: Time.openapi({ description: "Traffic from this time on is grouped by the rule" }),
    createdBy: z.string(),
    createdAt: Time,
  })
  .openapi("PathGroup");

export const GroupListSchema = z
  .object({
    groups: z.array(GroupSchema),
    limit: z.number().int().openapi({ description: "Most groups a team can have" }),
  })
  .openapi("PathGroupList");

export const CreateGroupBody = z
  .object({
    name: z.string().trim().min(1).max(MAX_NAME_LENGTH).openapi({ example: "Task desserts" }),
    method: Method,
    pattern: Pattern,
    regex: Regex,
    regroupDays: z.number().int().min(1).max(30).optional().openapi({
      description: "Also group the last N days of retained traffic. Omit to group new traffic only",
      example: 7,
    }),
  })
  .refine(oneRule, oneRuleMessage)
  .openapi("CreatePathGroup");

export const PreviewGroupBody = z
  .object({
    method: Method,
    pattern: Pattern,
    regex: Regex,
    days: z
      .number()
      .int()
      .min(1)
      .max(30)
      .default(7)
      .openapi({ description: "How many days of retained traffic to check" }),
  })
  .refine(oneRule, oneRuleMessage)
  .openapi("PreviewPathGroup");

const Overlap = z.object({ source: z.enum(["Auto", "Direct"]), label: z.string() });

export const GroupPreviewSchema = z
  .object({
    available: z
      .boolean()
      .openapi({ description: "False when analytics aren't configured (local dev)" }),
    days: z.number().int(),
    requests: z.number().openapi({ description: "Requests the rule would group" }),
    paths: z.number().int().openapi({ description: "Different raw paths it would group" }),
    unmatched: z
      .number()
      .int()
      .openapi({ description: "Nearby paths (same first segment) it would not group" }),
    matches: z.array(z.string()),
    nonMatches: z.array(z.string()),
    overlaps: z
      .array(Overlap)
      .openapi({ description: "Existing groups and automatic routes these paths belong to today" }),
    numericHint: z.object({ regex: z.string() }).nullable().openapi({
      description: "A stricter rule that keeps words such as `search` out of an ID position",
    }),
    truncated: z
      .boolean()
      .openapi({ description: "True when traffic had more distinct paths than could be checked" }),
  })
  .openapi("PathGroupPreview");

export const SuggestGroupBody = z
  .object({
    samples: z
      .array(z.string().trim().min(1).max(256))
      .min(3)
      .max(5)
      .optional()
      .openapi({
        description: "3 to 5 different example paths with the same number of segments",
        example: ["/task/1/dessert", "/task/2/dessert", "/task/3/dessert"],
      }),
    description: z.string().trim().min(3).max(500).optional().openapi({
      description:
        "Plain words, e.g. “recipe pages by name”. An AI model drafts the rule; you review it before saving.",
      example: "recipe pages by name",
    }),
  })
  .refine((v) => (v.samples === undefined) !== (v.description === undefined), {
    error: "Send exactly one of samples or description",
  })
  .openapi("SuggestPathGroup");

export const GroupSuggestionSchema = z
  .object({
    source: z.enum(["samples", "ai"]),
    name: z.string().nullable(),
    method: z.enum(METHOD_CHOICES),
    pattern: z.string(),
    segments: z
      .array(z.object({ text: z.string(), variable: z.boolean() }))
      .nullable()
      .openapi({ description: "For samples: which segments are fixed and which vary" }),
  })
  .openapi("PathGroupSuggestion");
