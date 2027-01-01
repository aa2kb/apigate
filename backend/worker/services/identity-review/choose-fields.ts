import { labels } from "../../schemas-identity";
import type { Field, Rule } from "../../schemas-identity";
import { describeField } from "../identity-rule/describe-field";
import type { ObservedField, ReviewItem } from "./observed-fields";

const SEEN_ENOUGH = 5;
const SEEN_ENOUGH_FOR_VOTE = 3;

type Choice = { fields: Rule["fields"]; changes: string[] };

/** Why a field that was seen in one place can be used: seen often enough, or approved by the AI's votes. */
function reasonFor(
  choice: ObservedField,
  safe: readonly ObservedField[],
  votes: readonly number[],
): string | null {
  if (choice.mapping.from === "jwt" || choice.count >= SEEN_ENOUGH) return "Automatic";
  const mayVote = choice.field !== "id" && choice.count >= SEEN_ENOUGH_FOR_VOTE;
  return mayVote && votes.includes(safe.indexOf(choice)) ? "AI" : null;
}

/** Adds the fields that were seen in exactly one place and drops a saved field that became ambiguous. */
export function chooseFields({ row, safe }: ReviewItem, votes: readonly number[]): Choice {
  const fields: Rule["fields"] = { ...row.config.fields };
  const changes: string[] = [];
  const reviewField = (field: Field): void => {
    const matches = safe.filter((seen) => seen.field === field);
    const [choice] = matches;
    if (!choice) return;
    if (matches.length > 1) {
      if (!fields[field]) return;
      fields[field] = undefined;
      changes.push(`Ambiguous · ${field}`);
      return;
    }
    const reason = reasonFor(choice, safe, votes);
    if (fields[field] || reason === null) return;
    fields[field] = choice.mapping;
    changes.push(`${reason} · ${field} ${describeField(choice.mapping)}`);
  };
  for (const field of labels) reviewField(field);
  return { fields, changes };
}
