import { z } from "zod";

import type { SaasHostname, HostnameStatus } from "./model";

const validationError = z.object({ message: z.string().nullish() });

export const hostnameSchema = z.object({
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
