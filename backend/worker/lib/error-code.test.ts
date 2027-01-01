import { describe, expect, it } from "vitest";

import { errorCode } from "./error-code";
import { HttpError } from "./http-error";

describe("errorCode", () => {
  it("reads the code, the reason, the code of the cause, or the name", () => {
    const database = Object.assign(new Error("duplicate key (email)=(a@example.com)"), {
      code: "23505",
    });
    expect(errorCode(database)).toBe("23505");
    expect(errorCode(new Error("Failed query", { cause: database }))).toBe("23505");
    expect(errorCode(Object.assign(new Error("Clerk"), { reason: "jwk-remote-invalid" }))).toBe(
      "jwk-remote-invalid",
    );
    expect(errorCode(new HttpError(409, "conflict", "Taken"))).toBe("conflict");
    expect(errorCode(new SyntaxError("Unexpected token"))).toBe("SyntaxError");
  });

  it("never passes on free text or a value that is not an error", () => {
    const leaky = Object.assign(new Error("x"), { code: "a@example.com", reason: "two words" });
    expect(errorCode(leaky)).toBe("Error");
    expect(errorCode("a@example.com")).toBe("unknown");
    expect(errorCode(null)).toBe("unknown");
  });
});
