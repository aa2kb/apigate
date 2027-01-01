import { expect, it } from "vitest";

import { readReviewList } from "./review-list";

function reply(content: string): { choices: { message: { content: string } }[] } {
  return { choices: [{ message: { content } }] };
}

it("returns ordered matches and grouped votes without coercing entries", () => {
  const input = reply('{"matches":[null,"/tasks"],"approved":[[2,0],[]]}');
  expect(readReviewList(input, "matches")).toEqual([null, "/tasks"]);
  expect(readReviewList(input, "approved")).toEqual([[2, 0], []]);
});

it("keeps parsing failures distinct from missing or non-list decisions", () => {
  expect(() => readReviewList({}, "approved")).toThrow(TypeError);
  expect(() => readReviewList({ choices: [] }, "matches")).toThrow(SyntaxError);
  expect(() => readReviewList(reply("{"), "approved")).toThrow(SyntaxError);
  expect(() => readReviewList(reply("null"), "matches")).toThrow(TypeError);
  expect(() => readReviewList(reply("{}"), "approved")).toThrow(Error);
  expect(() => readReviewList(reply('{"matches":1}'), "matches")).toThrow(Error);
});
