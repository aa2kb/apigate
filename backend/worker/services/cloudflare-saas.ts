/**
 * Cloudflare for SaaS custom hostnames on the apigate.dev zone (docs/team-domains.md).
 * Production: API token CF_SAAS_TOKEN (zone SSL and Certificates Edit) + CF_ZONE_ID.
 * Local: SAAS_MODE=simulate makes every hostname active at once, without calling Cloudflare.
 */
import { HttpError } from "../lib/errors";
import { randomId } from "../lib/ids";
import { logFailure } from "../log-failure";
import type { Bindings } from "../types";

export type HostnameStatus = "pending" | "active" | "failed";

/** What APIGate keeps from a Cloudflare custom hostname. */
export type SaasHostname = {
  id: string;
  status: HostnameStatus;
  sslStatus: string | null;
  errors: string[];
};

export interface SaasClient {
  create(hostname: string): Promise<SaasHostname>;
  get(id: string): Promise<SaasHostname | null>;
  remove(id: string): Promise<void>;
}

type CfHostname = {
  id: string;
  status?: string;
  verification_errors?: string[];
  ssl?: { status?: string; validation_errors?: { message?: string }[] };
};

const FAILED_HOSTNAME: ReadonlySet<string> = new Set([
  "blocked",
  "moved",
  "deleted",
  "test_failed",
]);
const FAILED_SSL: ReadonlySet<string> = new Set([
  "validation_timed_out",
  "issuance_timed_out",
  "deployment_timed_out",
  "expired",
  "deleted",
]);

/** Maps a Cloudflare custom hostname to pending / active / failed. */
export function toSaasHostname(h: CfHostname): SaasHostname {
  const ssl = h.ssl?.status ?? null;
  const errors = [
    ...(h.verification_errors ?? []),
    ...(h.ssl?.validation_errors ?? []).map((e) => e.message ?? ""),
  ].filter(Boolean);
  let status: HostnameStatus = "pending";
  if (h.status === "active" && ssl === "active") status = "active";
  else if (FAILED_HOSTNAME.has(h.status ?? "") || FAILED_SSL.has(ssl ?? "")) status = "failed";
  return { id: h.id, status, sslStatus: ssl, errors };
}

type FetchFn = typeof fetch;

const answerFailure = logFailure({ operation: "cloudflare.hostnames.answer", fallback: {} });

/** Client for the Custom Hostnames API. `fetchFn` is replaceable in tests. */
export function createCloudflareSaas(
  token: string,
  zoneId: string,
  fetchFn: FetchFn = fetch,
): SaasClient {
  const base = `https://api.cloudflare.com/client/v4/zones/${zoneId}/custom_hostnames`;
  async function call(
    path: string,
    init: RequestInit = {},
  ): Promise<{
    status: number;
    body: { success?: boolean; result?: CfHostname; errors?: { message: string }[] };
  }> {
    const res = await fetchFn(`${base}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    });
    return { status: res.status, body: (await res.json().catch(answerFailure)) as never };
  }
  const failure = (body: { errors?: { message: string }[] }) =>
    new HttpError(
      502,
      "cloudflare_error",
      body.errors?.[0]?.message ?? "Cloudflare didn't accept this domain",
    );

  return {
    async create(hostname) {
      const { body } = await call("", {
        method: "POST",
        body: JSON.stringify({
          hostname,
          ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } },
        }),
      });
      if (!body.success || !body.result) throw failure(body);
      return toSaasHostname(body.result);
    },
    async get(id) {
      const { status, body } = await call(`/${id}`);
      if (status === 404) return null;
      if (!body.success || !body.result) throw failure(body);
      return toSaasHostname(body.result);
    },
    async remove(id) {
      const { status, body } = await call(`/${id}`, { method: "DELETE" });
      if (status !== 404 && !body.success) throw failure(body);
    },
  };
}

/** Local stand-in: hostnames are active immediately. */
export function createSimulatedSaas(): SaasClient {
  return {
    create: async () => ({
      id: `sim_${randomId(16)}`,
      status: "active",
      sslStatus: "active",
      errors: [],
    }),
    get: async (id) => ({ id, status: "active", sslStatus: "active", errors: [] }),
    remove: async () => undefined,
  };
}

/** The client for this environment; fails clearly when production isn't configured. */
export function saasClient(
  env: Pick<Bindings, "SAAS_MODE" | "CF_ZONE_ID" | "CF_SAAS_TOKEN">,
): SaasClient {
  if (env.SAAS_MODE === "simulate") return createSimulatedSaas();
  if (!env.CF_SAAS_TOKEN || !env.CF_ZONE_ID) {
    throw new HttpError(502, "not_configured", "Custom domains aren't set up on this server");
  }
  return createCloudflareSaas(env.CF_SAAS_TOKEN, env.CF_ZONE_ID);
}
