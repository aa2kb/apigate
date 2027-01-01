import { HttpError } from "../../lib/errors";
import { logFailure } from "../../log-failure";
import { draftRequest } from "./draft-request";

const ENDPOINT = "https://api.openai.com/v1/chat/completions";
const TIMEOUT_MS = 20_000;
const answerFailure = logFailure({ operation: "path_groups.ai.answer", fallback: null });

const draftError = (message: string): HttpError => new HttpError(502, "ai_failed", message);

/** Sends one request to the model and returns its answer unchecked. */
export async function askForDraft(
  { apiKey, fetcher = fetch }: { apiKey: string; fetcher?: typeof fetch | undefined },
  description: string,
  routes: string[],
): Promise<unknown> {
  let reply: Response;
  try {
    reply = await fetcher(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: draftRequest(description, routes),
    });
  } catch {
    throw draftError("The AI draft took too long. Try again, or write the pattern yourself.");
  }
  if (!reply.ok) {
    throw draftError("The AI draft failed. Try again, or write the pattern yourself.");
  }
  return reply.json().catch(answerFailure);
}
