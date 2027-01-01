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
