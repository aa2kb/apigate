import { afterEach, describe, expect, it, vi } from "vitest";

import { createFakeSaas } from "../test/fake-saas";
import { removeHostname } from "./remove-hostname";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("removeHostname", () => {
  it("removes the hostname", async () => {
    const { client, hostnames } = createFakeSaas();
    const { id } = await client.create("api.example.com");
    await removeHostname(client, id);
    expect(hostnames.size).toBe(0);
  });

  it("logs a failure with the hostname's id and carries on", async () => {
    const print = vi.spyOn(console, "error").mockReturnValue();
    const { client } = createFakeSaas();
    vi.spyOn(client, "remove").mockRejectedValue(new TypeError("network down"));
    await removeHostname(client, "cf_9");
    expect(print.mock.calls).toEqual([
      [
        JSON.stringify({
          level: "error",
          operation: "domains.hostname.remove",
          code: "TypeError",
          traceId: "cf_9",
        }),
      ],
    ]);
  });
});
