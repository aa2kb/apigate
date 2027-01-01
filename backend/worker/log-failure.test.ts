import { afterEach, describe, expect, it, vi } from "vitest";

import { logFailure } from "./log-failure";

describe("logFailure", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs the failure and answers with the fallback", async () => {
    const error = vi.spyOn(console, "error").mockReturnValue();
    const work = Promise.reject(new RangeError("secret link"));
    await expect(
      work.catch(logFailure({ operation: "callback.brand", fallback: null })),
    ).resolves.toBeNull();
    expect(error).toHaveBeenCalledExactlyOnceWith(
      '{"level":"error","operation":"callback.brand","code":"RangeError"}',
    );
  });
});
