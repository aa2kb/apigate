import { afterEach, describe, expect, it, vi } from "vitest";

import { writeLog } from "./write-log";

describe("writeLog", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes one JSON line with the code and never the message", () => {
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    const error = new TypeError("a@example.com could not be read");
    writeLog({ level: "warn", operation: "gateway.usage", error, traceId: "req_1" });
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '{"level":"warn","operation":"gateway.usage","code":"TypeError","traceId":"req_1"}',
    );
  });
});
