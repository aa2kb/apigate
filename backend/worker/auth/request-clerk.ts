const TIMEOUT_MS = 6000;

/** One GET to the Clerk API. The caller checks the status; a redirect comes back as it is. */
export async function requestClerk(secret: string, path: string): Promise<Response> {
  if (!secret) throw new Error("Missing directory credential");
  // Construct the actual Workers request even under a stubbed fetch. Reject
  // every redirect without forwarding the directory credential to its target.
  const request = new Request(`https://api.clerk.com/v1/${path}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Authorization: `Bearer ${secret}` },
  });
  return fetch(request);
}
