import { z } from "zod";

import { HttpError } from "../../lib/errors";
import { logFailure } from "../../log-failure";
import type { SaasHostname, SaasClient } from "./model";
import { hostnameSchema, toSaasHostname } from "./to-saas-hostname";

const responseSchema = z.object({
  success: z.boolean().optional(),
  result: z.unknown().optional(),
  errors: z.array(z.object({ message: z.string().optional() })).nullish(),
});

type CfResponse = z.infer<typeof responseSchema>;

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
