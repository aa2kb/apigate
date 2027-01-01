import { HttpError } from "../lib/errors";
import { compileRule, MAX_NAME_LENGTH, validateName } from "../lib/path-groups";
import type { RuleMethod } from "../lib/path-groups";
import { askForDraft } from "./path-group-ai/ask-for-draft";
import { toRuleMethod } from "./path-groups/to-rule-method";
import { readPathGroupDraft } from "./read-path-group-draft";

export type AiDraft = { name: string; method: RuleMethod; pattern: string };

/** One draft from plain words. The result is validated like any rule and the user reviews it before it is saved. */
export async function draftFromDescription(
  { apiKey, fetcher }: { apiKey: string | undefined; fetcher?: typeof fetch },
  description: string,
  routes: string[],
): Promise<AiDraft> {
  if (!apiKey) {
    throw new HttpError(
      503,
      "ai_unavailable",
      "AI drafts aren't set up on this gateway. Write the pattern or use sample paths instead.",
    );
  }
  const draft = readPathGroupDraft(await askForDraft({ apiKey, fetcher }, description, routes));
  const pattern = draft.pattern.trim();
  if (!compileRule({ kind: "pattern", pattern }).ok) {
    throw new HttpError(
      502,
      "ai_failed",
      "The AI draft wasn't a usable pattern. Describe it differently, or write the pattern yourself.",
    );
  }
  const name = draft.name.trim().slice(0, MAX_NAME_LENGTH);
  return {
    name: validateName(name) ? "New group" : name,
    method: toRuleMethod(draft.method),
    pattern,
  };
}
