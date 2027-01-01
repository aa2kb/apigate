import { z } from "@hono/zod-openapi";

import { parseJson } from "../lib/parse-json";

const message = z.object({ content: z.string() });
const choice = z.object({ message });
const completion = z.object({ choices: z.array(choice) });
const draft = z.record(z.string(), z.unknown());

type PathGroupDraft = {
  readonly name: string;
  readonly method: string;
  readonly pattern: string;
};

const textOf = (value: unknown): string => (typeof value === "string" ? value : "");

/** The model's draft as it was sent, unchecked. A part that is missing or is not text comes back empty. */
export function readPathGroupDraft(answer: unknown): PathGroupDraft {
  const choices = completion.safeParse(answer).data?.choices ?? [];
  const parts = draft.safeParse(parseJson(choices[0]?.message.content ?? "")).data ?? {};
  return {
    name: textOf(parts.name),
    method: textOf(parts.method),
    pattern: textOf(parts.pattern),
  };
}
