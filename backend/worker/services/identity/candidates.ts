import { labels } from "../../schemas-identity";
import type { Field, Mapping } from "../../schemas-identity";

/** A place in a request where a field of a user can be found. */
export type Candidate = { readonly field: Field; readonly mapping: Mapping };

// A closed vocabulary also bounds the number of counters per rule.
// Never enumerate, send or persist arbitrary incoming property names.
const vocabulary: Record<Field, string[]> = {
  id: ["userId", "user_id", "user.id", "customer.id", "account.userId"],
  firstName: ["firstName", "given_name", "user.firstName"],
  lastName: ["lastName", "family_name", "user.lastName"],
  displayName: ["displayName", "user.displayName"],
  email: ["email", "user.email"],
};
const claimNames: Record<Field, string> = {
  id: "sub",
  firstName: "given_name",
  lastName: "family_name",
  displayName: "name",
  email: "email",
};
const headerNames: Record<Field, string> = {
  id: "x-user-id",
  firstName: "x-user-first-name",
  lastName: "x-user-last-name",
  displayName: "x-user-display-name",
  email: "x-user-email",
};

function mappingsOf(field: Field): Mapping[] {
  return [
    { from: "jwt", path: claimNames[field] },
    { from: "header", path: headerNames[field] },
    ...vocabulary[field].flatMap((path): Mapping[] =>
      path.includes(".")
        ? [{ from: "body", path }]
        : [
            { from: "body", path },
            { from: "query", path },
          ],
    ),
  ];
}

/** Every place where automatic discovery looks for an identity field, in the order it is tried. */
export const candidates: readonly Candidate[] = labels.flatMap((field) =>
  mappingsOf(field).map((mapping) => ({ field, mapping })),
);
