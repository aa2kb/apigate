/**
 * Only a definitive answer from the configured Clerk instance may revoke a
 * token. A network failure, rate limit or generic 404 is not such an answer.
 * No token supplied by the caller is ever forwarded.
 */
export async function clerkOwnerDisabled(id: string, secret: string): Promise<boolean> {
  try {
    const res = await fetch("https://api.clerk.com/v1/users/" + encodeURIComponent(id), {
      headers: { Authorization: "Bearer " + secret },
      redirect: "manual",
      signal: AbortSignal.timeout(2000),
    });
    if (res.status === 404) {
      const { errors } = await res.json() as { errors?: Array<{ code: string }> };
      if (errors?.some((entry) => entry.code === "resource_not_found")) return true;
    } else if (res.status === 200) {
      const user = await res.json() as { id?: string; banned?: boolean; deleted?: boolean };
      if (user.id === id) {
        if (user.banned === true || user.deleted === true) return true;
        if (user.banned === false) return false;
      }
    }
  } catch {
    // Do not log an upstream response, user id, credential or URL.
  }
  console.warn("Clerk account check unavailable. Retrying on next personal token use.");
  return false;
}
