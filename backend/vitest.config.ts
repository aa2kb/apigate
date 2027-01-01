import { randomBytes, generateKeyPairSync } from "node:crypto";
import path from "node:path";

import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

import { testDatabase } from "./scripts/postgres/test-database.ts";

/** A throwaway RSA key pair per test run: tests sign Clerk-style session tokens, the Worker verifies them with CLERK_JWT_KEY. */
const clerkKeys = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

/** Test-only secrets (random, never used outside tests). */
const TEST_SECRETS = {
  TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64url"),
  CLERK_JWT_KEY: clerkKeys.publicKey,
  TEST_CLERK_PRIVATE_KEY: clerkKeys.privateKey,
};

process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = testDatabase();

export default defineConfig({
  test: {
    fileParallelism: false,
    projects: [
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./worker/wrangler.local.jsonc" },
            miniflare: { bindings: TEST_SECRETS },
          }),
        ],
        test: {
          name: "worker",
          globalSetup: ["./scripts/postgres/prepare-database.ts"],
          include: ["worker/**/*.test.ts", "../cli/tests/**/*.test.ts"],
          setupFiles: ["./worker/test/apply-migrations.ts"],
        },
      },
      {
        test: {
          name: "tools",
          root: path.resolve(import.meta.dirname, ".."),
          environment: "node",
          include: [
            "scripts/**/*.test.ts",
            "backend/scripts/**/*.test.ts",
            "docs/scripts/**/*.test.ts",
          ],
        },
      },
    ],
  },
});
