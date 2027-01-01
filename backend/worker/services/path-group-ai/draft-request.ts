import { MAX_NAME_LENGTH, METHOD_CHOICES } from "../../lib/path-groups";

/** Model that drafts a group from a description. Recommended: put Cloudflare AI Gateway in front for logging and limits. */
export const AI_MODEL = "gpt-5.4-mini";

const SYSTEM = `You write path grouping rules for an API gateway.
A rule folds many request paths into one route. Reply with JSON only: {"name","method","pattern"}.
- pattern: starts with /, uses whole segments only. Use {word} (letters, digits, underscore, starting with a letter) for one varying segment. Never put a placeholder inside a segment (/a-{id} is invalid). At least one placeholder. At most 12 segments.
- method: ANY, or one HTTP method.
- name: a short human label, at most ${MAX_NAME_LENGTH} characters.
Prefer the narrowest pattern that covers what the user described. Existing routes are listed only as context.`;

const ANSWER_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "path_group",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "method", "pattern"],
      properties: {
        name: { type: "string" },
        method: { type: "string", enum: [...METHOD_CHOICES] },
        pattern: { type: "string" },
      },
    },
  },
};

/** The JSON body that asks the model for one draft. `routes` are the masked routes it may see. */
export function draftRequest(description: string, routes: string[]): string {
  const content = `Description: ${description}\n\nExisting routes (masked):\n${routes.join("\n") || "(none yet)"}`;
  return JSON.stringify({
    model: AI_MODEL,
    max_completion_tokens: 300,
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content },
    ],
    response_format: ANSWER_FORMAT,
  });
}
