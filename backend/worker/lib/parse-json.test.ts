import { describe, expect, it } from "vitest";

import { parseJson } from "./parse-json";

describe("parseJson", () => {
  it("parses every JSON type", () => {
    expect(parseJson('{"a":[1,true]}')).toStrictEqual({ a: [1, true] });
    expect(parseJson('"text"')).toBe("text");
    expect(parseJson("null")).toBeNull();
  });

  it("answers undefined for text that is not JSON", () => {
    expect(parseJson("")).toBeUndefined();
    expect(parseJson("{broken")).toBeUndefined();
  });
});
