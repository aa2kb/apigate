import { writeLog } from "../../write-log";
import { describeField } from "../identity-rule/describe-field";
import { AI_MODEL } from "../path-group-ai/draft-request";
import { readReviewList } from "../review-list";
import type { ReviewItem } from "./observed-fields";

const LONGEST_WAIT = 15_000;
const LONGEST_ANSWER = 600;
const INSTRUCTION =
  'Independently review each array of identity fields. Return JSON {"approved":[[0,1],[]]} with one array of zero-based indices per endpoint for unambiguous first or last name, display name or email only. Never infer IDs or choose between conflicting fields.';

/** Who asks for the review: the team, the AI key when there is one, and the request function of a test. */
export type Reviewer = {
  teamId: string;
  key?: string | undefined;
  fetcher?: typeof fetch | undefined;
};

/** The approved field numbers for each endpoint, with the status to show for the review. */
export type Votes = { approved: number[][]; status: string };

type ObservedInput = { field: string; type: "string"; count: number }[];

function isVoteList(list: unknown[], size: number): list is number[][] {
  return (
    list.length === size &&
    list.every((item) => Array.isArray(item) && item.every((vote) => Number.isInteger(vote)))
  );
}

async function requestVotes(
  input: ObservedInput[],
  key: string,
  fetcher: typeof fetch,
): Promise<number[][]> {
  const response = await fetcher("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(LONGEST_WAIT),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: AI_MODEL,
      max_completion_tokens: LONGEST_ANSWER,
      response_format: { type: "json_object" },
      store: false,
      messages: [
        { role: "system", content: INSTRUCTION },
        { role: "user", content: JSON.stringify(input) },
      ],
    }),
  });
  if (!response.ok) throw new Error("The identity review was refused");
  const approved = readReviewList(await response.json(), "approved");
  if (!isVoteList(approved, input.length)) throw new Error("The identity review is no vote list");
  return approved;
}

/** Asks the AI which observed names and emails are unambiguous. Only field names and counts are sent. */
export async function askForVotes(
  batch: readonly ReviewItem[],
  { teamId, key, fetcher = fetch }: Reviewer,
): Promise<Votes> {
  const input = batch.map(({ safe }) =>
    safe.map(({ mapping, count }) => ({
      field: describeField(mapping),
      type: "string" as const,
      count,
    })),
  );
  if (input.every((fields) => fields.length === 0)) {
    return { approved: [], status: "No observations" };
  }
  const unavailable = { approved: [], status: "AI unavailable" };
  if (key === undefined || key === "") return unavailable;
  try {
    return { approved: await requestVotes(input, key, fetcher), status: "AI reviewed" };
  } catch (error) {
    writeLog({ level: "error", operation: "identity.review.ai", error, traceId: teamId });
    return unavailable;
  }
}
