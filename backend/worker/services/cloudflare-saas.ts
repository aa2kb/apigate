/**
 * Cloudflare for SaaS custom hostnames on the apigate.dev zone (docs/team-domains.md).
 * Production: API token CF_SAAS_TOKEN (zone SSL and Certificates Edit) + CF_ZONE_ID.
 * Local: SAAS_MODE=simulate makes every hostname active at once, without calling Cloudflare.
 */
import { z } from "zod";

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

export type SaasClient = {
  create: (hostname: string) => Promise<SaasHostname>;
  get: (id: string) => Promise<SaasHostname | null>;
  remove: (id: string) => Promise<void>;
};

const validationError = z.object({ message: z.string().nullish() });
const hostnameSchema = z.object({
  id: z.string(),
  status: z.string().nullish(),
  verification_errors: z.array(z.string()).nullish(),
  ssl: z
    .object({
      status: z.string().nullish(),
      validation_errors: z.array(validationError).nullish(),
    })
    .nullish(),
});
type CfHostname = z.infer<typeof hostnameSchema>;

const responseSchema = z.object({
  success: z.boolean().optional(),
  result: z.unknown().optional(),
  errors: z.array(z.object({ message: z.string().optional() })).nullish(),
});
type CfResponse = z.infer<typeof responseSchema>;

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
export function toSaasHostname(hostname: CfHostname): SaasHostname {
  const ssl = hostname.ssl?.status ?? null;
  const errors = hostnameErrors(hostname);
  let status: HostnameStatus = "pending";
  if (hostname.status === "active" && ssl === "active") status = "active";
  else if (FAILED_HOSTNAME.has(hostname.status ?? "") || FAILED_SSL.has(ssl ?? "")) {
    status = "failed";
  }
  return { id: hostname.id, status, sslStatus: ssl, errors };
}

function hostnameErrors(hostname: CfHostname): string[] {
  return [
    ...(hostname.verification_errors ?? []),
    ...(hostname.ssl?.validation_errors ?? []).map((e) => e.message ?? ""),
  ].filter(Boolean);
}

type FetchFn = typeof fetch;

const answerFailure = logFailure({ operation: "cloudflare.hostnames.answer", fallback: {} });

function failure(body: CfResponse): HttpError {
  return new HttpError(
    502,
    "cloudflare_error",
    body.errors?.[0]?.message ?? "Cloudflare didn't accept this domain",
  );
}
function hostnameResult(body: CfResponse): SaasHostname {
  const result = hostnameSchema.safeParse(body.result);
  if (!body.success || !result.success) throw failure(body);
  return toSaasHostname(result.data);
}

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
    body: CfResponse;
  }> {
    const res = await fetchFn(`${base}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    });
    const result = responseSchema.safeParse(await res.json().catch(answerFailure));
    return { status: res.status, body: result.success ? result.data : {} };
  }

  return {
    async create(hostname) {
      const { body } = await call("", {
        method: "POST",
        body: JSON.stringify({
          hostname,
          ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } },
        }),
      });
      return hostnameResult(body);
    },
    async get(id) {
      const { status, body } = await call(`/${id}`);
      if (status === 404) return null;
      return hostnameResult(body);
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
