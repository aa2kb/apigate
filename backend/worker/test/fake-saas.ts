import type * as cloudflareSaas from "../services/cloudflare-saas";
import type { SaasClient, SaasHostname } from "../services/cloudflare-saas";

type FakeSaas = {
  client: SaasClient;
  hostnames: Map<string, SaasHostname & { hostname: string }>;
  activate: (hostname: string) => void;
};
/** In-memory Cloudflare for SaaS: hostnames start pending; tests flip them with `activate`. */
export function createFakeSaas(): FakeSaas {
  const hostnames = new Map<string, SaasHostname & { hostname: string }>();
  let next = 0;
  const client: SaasClient = {
    async create(hostname) {
      const entry = {
        id: `cf_${++next}`,
        hostname,
        status: "pending" as const,
        sslStatus: "pending_validation",
        errors: [],
      };
      hostnames.set(entry.id, entry);
      return entry;
    },
    async get(id) {
      return hostnames.get(id) ?? null;
    },
    async remove(id) {
      hostnames.delete(id);
    },
  };
  return {
    client,
    hostnames,
    /** Marks the hostname active, as Cloudflare does once the CNAME points to us. */
    activate(hostname: string) {
      for (const entry of hostnames.values()) {
        if (entry.hostname === hostname) {
          Object.assign(entry, { status: "active", sslStatus: "active" });
        }
      }
    },
  };
}

/** Each test file loads a fresh instance after the Vitest setup resets its modules. */
export const fakeSaas = createFakeSaas();

/** vi.mock("../services/cloudflare-saas", …) factory: the real module with saasClient() replaced. */
export async function fakeSaasModule(): Promise<typeof cloudflareSaas> {
  const real = await import("../services/cloudflare-saas");
  return { ...real, saasClient: () => fakeSaas.client };
}
