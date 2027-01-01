import { HttpError } from "../lib/errors";
import {
  autoTemplate,
  compileRule,
  isRouteWord,
  learnPositions,
  MAX_NAME_LENGTH,
  METHOD_CHOICES,
  segmentsOf,
  validateName,
} from "../lib/path-groups";
import type { GroupRule, RuleMethod } from "../lib/path-groups";

/** Model that drafts a group from a description. Recommended: put Cloudflare AI Gateway in front for logging and limits. */
export const AI_MODEL = "gpt-5.4-mini";
const ENDPOINT = "https://api.openai.com/v1/chat/completions";
const SHOWN_ROUTES = 30;

export type AiDraft = { name: string; method: RuleMethod; pattern: string };

/**
 * Routes the model may see: the current grouped routes of this team, with every ID, date and learned value masked,
 * and anything that looks personal (an @, %-encoding, a long value) masked too. Never headers, bodies or keys.
 */
export function maskedRoutes(rows: { path: string }[], rules: GroupRule[]): string[] {
  const learned = learnPositions(rows.map((r) => r.path));
  const out = new Set<string>();
  for (const r of rows) {
    const { template } = autoTemplate(r.path, learned);
    const masked = segmentsOf(template).map((s) =>
      /[@%]/.test(s) || (s.length > 32 && !isRouteWord(s)) ? "{value}" : s,
    );
    out.add(`/${masked.join("/")}`);
    if (out.size >= SHOWN_ROUTES) break;
  }
  return [...out, ...rules.map((g) => g.pattern)].slice(0, SHOWN_ROUTES + rules.length);
}

const SYSTEM = `You write path grouping rules for an API gateway.
A rule folds many request paths into one route. Reply with JSON only: {"name","method","pattern"}.
- pattern: starts with /, uses whole segments only. Use {word} (letters, digits, underscore, starting with a letter) for one varying segment. Never put a placeholder inside a segment (/a-{id} is invalid). At least one placeholder. At most 12 segments.
- method: ANY, or one HTTP method.
- name: a short human label, at most ${MAX_NAME_LENGTH} characters.
Prefer the narrowest pattern that covers what the user described. Existing routes are listed only as context.`;

/** One draft from plain words. The result is validated like any rule and the user reviews it before it is saved. */
export async function draftFromDescription(
  env: { OPENAI_API_KEY?: string },
  description: string,
  context: string[],
  fetcher: typeof fetch = fetch,
): Promise<AiDraft> {
  if (!env.OPENAI_API_KEY) {
    throw new HttpError(
      503,
      "ai_unavailable",
      "AI drafts aren't set up on this gateway. Write the pattern or use sample paths instead.",
    );
  }
  let res: Response;
  try {
    res = await fetcher(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        model: AI_MODEL,
        max_completion_tokens: 300,
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: `Description: ${description}\n\nExisting routes (masked):\n${context.join("\n") || "(none yet)"}`,
          },
        ],
        response_format: {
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
        },
      }),
    });
  } catch {
    throw new HttpError(
      502,
      "ai_failed",
      "The AI draft took too long. Try again, or write the pattern yourself.",
    );
  }
  if (!res.ok) {
    throw new HttpError(
      502,
      "ai_failed",
      "The AI draft failed. Try again, or write the pattern yourself.",
    );
  }
  const data = (await res.json().catch(() => null)) as {
    choices?: { message?: { content?: string } }[];
  } | null;
  let draft: Partial<AiDraft> = {};
  try {
    draft = JSON.parse(data?.choices?.[0]?.message?.content ?? "{}");
  } catch {
    /* handled below */
  }
  const pattern = typeof draft.pattern === "string" ? draft.pattern.trim() : "";
  const method = METHOD_CHOICES.find((m) => m === draft.method) ?? "ANY";
  const name = typeof draft.name === "string" ? draft.name.trim().slice(0, MAX_NAME_LENGTH) : "";
  if (!compileRule({ kind: "pattern", pattern }).ok) {
    throw new HttpError(
      502,
      "ai_failed",
      "The AI draft wasn't a usable pattern. Describe it differently, or write the pattern yourself.",
    );
  }
  return { name: validateName(name) ? "New group" : name, method, pattern };
}
