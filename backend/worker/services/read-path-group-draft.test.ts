import { describe, expect, it } from "vitest";

import { readPathGroupDraft } from "./read-path-group-draft";

const answer = (content: string): unknown => ({ choices: [{ message: { content } }] });
const nothing = { name: "", method: "", pattern: "" };

describe("readPathGroupDraft", () => {
  it("reads the draft and leaves out what is not text", () => {
    const draft = { name: "Cases", method: "GET", pattern: "/cases/{id}" };
    expect(readPathGroupDraft(answer(JSON.stringify(draft)))).toEqual(draft);
    const mixed = JSON.stringify({ name: 7, pattern: "/a/{id}" });
    expect(readPathGroupDraft(answer(mixed))).toEqual({ ...nothing, pattern: "/a/{id}" });
  });

  it.each([null, {}, { choices: [] }, answer("no json"), answer("null"), answer("[]")])(
    "comes back empty for %j",
    (reply) => {
      expect(readPathGroupDraft(reply)).toEqual(nothing);
    },
  );
});
