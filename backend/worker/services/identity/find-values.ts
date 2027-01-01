import { labels } from "../../schemas-identity";
import type { Field, Mapping, Rule } from "../../schemas-identity";
import { candidates } from "./candidates";
import type { Candidate } from "./candidates";
import { extractValue } from "./extract-value";
import type { Value } from "./extract-value";
import type { TrustedSources } from "./open-sources";

const VERIFIED_SUBJECT: Mapping = { from: "jwt", path: "sub" };

/** What discovery saw in a request, and the values that the rule picks from it. */
export type FoundValues = { observed: Value[]; values: Value[] };

function readTrusted(rule: Rule, candidate: Candidate, sources: TrustedSources): Value | null {
  const { from, path } = candidate.mapping;
  if (from !== "jwt" && !sources.server) return null;
  const isTokenHeader = path.toLowerCase() === rule.jwt?.header.toLowerCase();
  if (from === "header" && isTokenHeader) return null;
  return extractValue(candidate, sources);
}

function mappingFor(rule: Rule, field: Field): Mapping | undefined {
  const isSubject = rule.automatic && rule.jwt !== undefined && field === "id";
  return rule.fields[field] ?? (isSubject ? VERIFIED_SUBJECT : undefined);
}

/** Reads the fields of a user from a request. Automatic discovery skips a field that it sees in two places. */
export function findValues(rule: Rule, sources: TrustedSources): FoundValues {
  const observed = candidates
    .filter(({ mapping }) => rule.automatic && (mapping.from === "jwt") === Boolean(rule.jwt))
    .map((candidate) => readTrusted(rule, candidate, sources))
    .filter((value) => value !== null);
  const values = labels.flatMap((field) => {
    const mapping = mappingFor(rule, field);
    const ambiguous = observed.filter((seen) => seen.field === field).length > 1;
    if (!mapping || ambiguous) return [];
    return readTrusted(rule, { field, mapping }, sources) ?? [];
  });
  return { observed, values };
}
