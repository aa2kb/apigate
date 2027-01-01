import { env } from "cloudflare:workers";

declare global {
  namespace Cloudflare {
    interface Env {
      /** PKCS#8 PEM private key of the test key pair (vitest.config.ts); CLERK_JWT_KEY holds its public key. */
      TEST_CLERK_PRIVATE_KEY: string;
    }
  }
}

export type TestUser = {
  email: string;
  firstName: string;
  lastName: string;
  clerkUserId: string;
  /** Authorization header value: pass as `request(..., { as })`. */
  as: string;
};

/** Header `cat` of Clerk session tokens (as in @clerk/backend). */
const SESSION_TOKEN_CATEGORY = "cl_B7d4PD111AAA";

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
const json64 = (value: unknown) => b64url(enc.encode(JSON.stringify(value)));

function pemBody(pem: string): Uint8Array {
  const base64 = pem.replaceAll(/-----[^-]+-----/g, "").replaceAll(/\s+/g, "");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

let keyPromise: Promise<CryptoKey> | undefined;
function signingKey() {
  keyPromise ??= crypto.subtle.importKey(
    "pkcs8",
    pemBody(env.TEST_CLERK_PRIVATE_KEY),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return keyPromise;
}

/** A Clerk-style RS256 session token with our custom claims (clerk/config.json → session.claims). */
export async function sessionToken(
  claims: Record<string, unknown>,
  ttlSeconds = 60,
): Promise<string> {
  const iat = Math.floor(Date.now() / 1000);
  const payload = {
    iss: "https://test.clerk.accounts.dev",
    sid: "sess_test",
    sts: "active",
    iat,
    nbf: iat - 5,
    exp: iat + ttlSeconds,
    ...claims,
  };
  const unsigned = `${json64({ alg: "RS256", typ: "JWT", kid: "ins_test", cat: SESSION_TOKEN_CATEGORY })}.${json64(payload)}`;
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    await signingKey(),
    enc.encode(unsigned),
  );
  return `${unsigned}.${b64url(new Uint8Array(signature))}`;
}

/** Stable fake Clerk id per email, so signing in twice is the same Clerk user. */
export function clerkIdFor(email: string): string {
  return `user_test_${email.toLowerCase().replaceAll(/[^a-z0-9]/g, "_")}`;
}

/** Signs in as a Clerk user: returns the Bearer header the web app would send. */
export async function signIn(
  email: string,
  firstName = "Test",
  lastName = "User",
  clerkUserId = clerkIdFor(email),
): Promise<TestUser> {
  const token = await sessionToken({
    sub: clerkUserId,
    email,
    first_name: firstName,
    last_name: lastName,
  });
  return { email, firstName, lastName, clerkUserId, as: `Bearer ${token}` };
}
