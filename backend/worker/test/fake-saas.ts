import type { SaasClient, SaasHostname } from "../services/cloudflare-saas";

/** In-memory Cloudflare for SaaS: hostnames start pending; tests flip them with `activate`. */
export function createFakeSaas() {
  const hostnames = new Map<string, SaasHostname & { hostname: string }>();
  let next = 0;
  const client: SaasClient = {
    async create(hostname) {
      const h = {
        id: `cf_${++next}`,
        hostname,
        status: "pending" as const,
        sslStatus: "pending_validation",
        errors: [],
      };
      hostnames.set(h.id, h);
      return h;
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
      for (const h of hostnames.values()) {
        if (h.hostname === hostname) Object.assign(h, { status: "active", sslStatus: "active" });
      }
    },
  };
}

/** One shared fake per test file: the app is re-imported after vi.resetModules(), so it lives on globalThis. */
const shared = globalThis as { __fakeSaas?: ReturnType<typeof createFakeSaas> };
export const fakeSaas = (shared.__fakeSaas ??= createFakeSaas());

/** vi.mock("../services/cloudflare-saas", …) factory: the real module with saasClient() replaced. */
export async function fakeSaasModule() {
  const real = await import("../services/cloudflare-saas");
  return { ...real, saasClient: () => fakeSaas.client };
}
