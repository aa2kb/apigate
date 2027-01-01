import { env } from "cloudflare:workers";
import { vi } from "vitest";
import type { Mock } from "vitest";

import type { GatewayEvent } from "../../directory/activity";
import { applyEvent } from "../../directory/apply-event";
import { projections } from "../../directory/projections";
import { sealSnapshot } from "../../directory/seal-snapshot";
import { testBindings } from "../../test/backend-bindings";

const backend = testBindings();

type PublishedGateway = {
  bindings: Cloudflare.Env;
  rows: Map<string, string>;
  get: Mock<(key: string) => string | null>;
  send: Mock<(event: GatewayEvent) => Promise<void>>;
};
/** Publish a sealed copy of the directory and prevent direct database access from the proxy. */
export async function published(base = env): Promise<PublishedGateway> {
  const rows = new Map<string, string>();
  const { records } = await projections(backend);
  for (const [address, row] of records) {
    rows.set(address, await sealSnapshot(backend, address, row));
  }
  const get = vi.fn((key: string) => rows.get(key) ?? null);
  const send = vi.fn(async (event: GatewayEvent) => applyEvent(backend, event));
  const bindings = Object.defineProperties(
    { ...base },
    {
      HYPERDRIVE: {
        enumerable: false,
        get() {
          throw new Error("The Proxy cannot reach Postgres");
        },
      },
      GATEWAY_KV: { value: { get } },
      GATEWAY_EVENTS: { value: { send } },
    },
  );
  return { bindings, rows, get, send };
}
