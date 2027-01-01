import { expect, it } from "vitest";

import { toLogEntry } from "./to-log-entry";

const ROW = {
  timestamp: "2026-12-05 10:20:00",
  integration_id: "in_a",
  method: "GET",
  path: "",
  status: 200,
  duration_ms: 12.6,
  key_id: "",
  request_id: "r1",
  code: "",
};

it("maps rows to entries", () => {
  expect(toLogEntry(ROW)).toEqual({
    at: Date.parse("2026-12-05T10:20:00Z"),
    integrationId: "in_a",
    method: "GET",
    path: "/",
    status: 200,
    durationMs: 13,
    keyId: null,
    requestId: "r1",
    code: null,
    calls: 1,
  });
  expect(toLogEntry({ ...ROW, calls: "2" }).calls).toBe(2);
});
