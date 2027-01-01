import { AI_MODEL } from "../path-group-ai/draft-request";
import { readReviewList } from "../review-list";
import type { Candidate } from "./pick-candidates";

const ENDPOINT = "https://api.openai.com/v1/chat/completions";
const TIMEOUT_MS = 15_000;
const SYSTEM =
  'Return JSON {"matches":[...]} in input order. For each route template select its clearly related prefix from its own list. Use null if uncertain. Never invent a prefix.';

type Model = { apiKey: string; fetcher?: typeof fetch | undefined };

function checkMatches(matches: unknown[], batch: Candidate["input"][]): (string | null)[] {
  const checked = batch.flatMap(({ prefixes }, index) => {
    const match = matches[index];
    if (match === null) return [null];
    return prefixes.filter((prefix) => prefix === match).slice(0, 1);
  });
  if (matches.length !== batch.length || checked.length !== batch.length) {
    throw new Error("Invalid review matches");
  }
  return checked;
}

/** Asks the model for the prefix each route belongs to: one of its own list, or null when it is not sure. */
export async function askForMatches(
  { apiKey, fetcher = fetch }: Model,
  batch: Candidate["input"][],
): Promise<(string | null)[]> {
  const reply = await fetcher(ENDPOINT, {
    method: "POST",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: AI_MODEL,
      max_completion_tokens: 600,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: JSON.stringify(batch) },
      ],
    }),
  });
  if (!reply.ok) throw new Error("The discovery review was refused");
  return checkMatches(readReviewList(await reply.json(), "matches"), batch);
}
