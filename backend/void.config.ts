// Local build and test configuration. No production bindings or routes.
import { defineConfig } from "void/config";

export default defineConfig({
  database: "pg",
  routing: { notFound: "404-page" },
  worker: { compatibility_date: "2026-12-01", compatibility_flags: ["nodejs_compat"] },
  cloudflare: {
    name: "apigate-local",
    workers_dev: false,
    preview_urls: false,
    routes: [],
    vars: {
      PUBLIC_URL: "http://127.0.0.1:5188",
      APP_URL: "http://127.0.0.1:5188",
      CLERK_AUTHORIZED_PARTIES: "http://127.0.0.1:5188",
      EMAIL_FROM: "no-reply@example.test",
      EMAIL_DELIVERY: "log",
      SAAS_MODE: "simulate",
      GATEWAY_BASE_DOMAIN: "localhost",
      SAAS_CNAME_TARGET: "edge.example.test",
      RESERVED_ZONE_LABELS: "test-sample,test-reserved",
      UNKNOWN_HOSTS: "reject",
      ALLOWED_EMAIL_DOMAINS: "",
      ALLOWED_EMAILS: "",
      CF_ACCOUNT_ID: "",
      CF_ZONE_ID: "",
    },
    migrations: [
      { tag: "v1", new_sqlite_classes: ["IntegrationToken"] },
      {
        tag: "v2",
        renamed_classes: [{ from: "IntegrationToken", to: "IntegrationTokenDurableObject" }],
      },
    ],
    send_email: [{ name: "EMAIL" }],
    hyperdrive: [{ binding: "HYPERDRIVE", id: "00000000000000000000000000000000" }],
    analytics_engine_datasets: [{ binding: "GATEWAY_ANALYTICS", dataset: "apigate_local" }],
    r2_buckets: [{ binding: "AVATARS", bucket_name: "apigate-local" }],
  },
});
